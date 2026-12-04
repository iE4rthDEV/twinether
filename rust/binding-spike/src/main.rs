//! M5 evidence collector. This standalone executable is never loaded by
//! the Electron app or Agent protocol, and never changes Windows routing.
use network_probe::{binding, http};
#[allow(dead_code)]
#[path = "../../network-agent/src/discovery.rs"]
mod discovery;

use native_tls::TlsConnector;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{
    collections::{BTreeSet, HashMap},
    io::{self, Write},
    net::{Ipv4Addr, SocketAddrV4, ToSocketAddrs},
    process::ExitCode,
    sync::mpsc,
    thread,
    time::{Duration, Instant},
};
use time::{OffsetDateTime, format_description::well_known::Rfc3339};

const HOST: &str = "api.ipify.org";
const SOCKET_DEADLINE: Duration = Duration::from_secs(10);
const CONNECT_TIMEOUT: Duration = Duration::from_secs(3);
const HELP: &str = "TwinEther M5 Binding Spike (Windows x64, read-only)\n\
Usage:\n\
  binding-spike --list\n\
  binding-spike --interface <GUID> [--interface <GUID>] [--repeat 1..5]\n\
  binding-spike --all [--repeat 1..5]\n\
--list performs local discovery only. Probes use https://api.ipify.org/ and\n\
return public IPv4 evidence in JSON. A successful run DOES NOT pass the M5\n\
dual-ISP/default-route-switch decision gate. No routing or Metric is changed.";

#[derive(Debug, PartialEq)]
enum Options {
    Help,
    List,
    Probe {
        ids: BTreeSet<String>,
        all: bool,
        repeat: u8,
    },
}
fn is_guid(value: &str) -> bool {
    value.len() == 36
        && value.bytes().enumerate().all(|(i, byte)| {
            if matches!(i, 8 | 13 | 18 | 23) {
                byte == b'-'
            } else {
                byte.is_ascii_hexdigit()
            }
        })
}
fn options(args: impl IntoIterator<Item = String>) -> Result<Options, String> {
    let mut args = args.into_iter().peekable();
    if args.peek().is_none() {
        return Ok(Options::Help);
    }
    let mut ids = BTreeSet::new();
    let mut all = false;
    let mut repeat = 1;
    let mut list = false;
    while let Some(flag) = args.next() {
        match flag.as_str() {
            "--help" | "-h" => return Ok(Options::Help),
            "--list" => list = true,
            "--all" => all = true,
            "--interface" => {
                let id = args
                    .next()
                    .ok_or("--interface needs an adapter GUID")?
                    .to_ascii_lowercase();
                if !is_guid(&id) {
                    return Err("Invalid interface GUID".into());
                }
                ids.insert(id);
            }
            "--repeat" => {
                repeat = args
                    .next()
                    .ok_or("--repeat needs a count")?
                    .parse()
                    .map_err(|_| "Invalid repeat count")?;
                if !(1..=5).contains(&repeat) {
                    return Err("--repeat must be between 1 and 5".into());
                }
            }
            _ => return Err(format!("Unknown option: {flag}")),
        }
    }
    if list {
        if all || !ids.is_empty() || repeat != 1 {
            return Err("--list cannot be combined with probe options".into());
        }
        return Ok(Options::List);
    }
    if all == !ids.is_empty() {
        return Err("Choose --all OR one or more --interface GUIDs".into());
    }
    Ok(Options::Probe { ids, all, repeat })
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct Adapter {
    id: String,
    name: String,
    status: String,
    ipv4: Option<Ipv4Addr>,
    is_physical: bool,
    #[serde(default)]
    index: Option<u32>,
}
fn adapters() -> io::Result<Vec<Adapter>> {
    // Reuse the shipped discovery implementation through its existing JSON
    // shape; this does not add fields or commands to the production Agent.
    let mut adapters: Vec<Adapter> =
        serde_json::from_value(serde_json::to_value(discovery::list_interfaces()?)?)?;
    for adapter in &mut adapters {
        adapter.index = binding::interface_index(&adapter.id).ok();
    }
    Ok(adapters)
}
fn select(adapters: Vec<Adapter>, ids: &BTreeSet<String>, all: bool) -> io::Result<Vec<Adapter>> {
    for id in ids {
        if !adapters.iter().any(|adapter| &adapter.id == id) {
            return Err(io::Error::other(format!("Interface {id} was not found")));
        }
    }
    let selected: Vec<_> = adapters
        .into_iter()
        .filter(|adapter| {
            if all {
                adapter.is_physical && adapter.status == "connected" && adapter.ipv4.is_some()
            } else {
                ids.contains(&adapter.id)
            }
        })
        .collect();
    if selected.is_empty() {
        return Err(io::Error::other("No eligible connected IPv4 interfaces"));
    }
    for adapter in &selected {
        if adapter.status != "connected" || adapter.ipv4.is_none() || adapter.index.is_none() {
            return Err(io::Error::other(format!(
                "Interface {} must be connected with IPv4 and an index",
                adapter.name
            )));
        }
    }
    Ok(selected)
}

fn resolve() -> io::Result<Ipv4Addr> {
    // DNS resolution uses the OS resolver once, before any probe. Every interface
    // then connects to the SAME IPv4 endpoint. This is not a per-interface DNS test.
    let (sender, receiver) = mpsc::sync_channel(1);
    thread::spawn(move || {
        let result = (HOST, 443).to_socket_addrs().and_then(|addresses| {
            addresses
                .filter_map(|address| match address.ip() {
                    std::net::IpAddr::V4(ip) => Some(ip),
                    _ => None,
                })
                .next()
                .ok_or_else(|| io::Error::other("Endpoint has no IPv4 address"))
        });
        let _ = sender.send(result);
    });
    receiver
        .recv_timeout(Duration::from_secs(5))
        .map_err(|_| io::Error::new(io::ErrorKind::TimedOut, "OS DNS lookup timed out"))?
}

fn counter_delta(
    before: &io::Result<HashMap<String, (u64, u64)>>,
    after: &io::Result<HashMap<String, (u64, u64)>>,
) -> Value {
    match (before, after) {
        (Ok(before), Ok(after)) => json!(after.iter().filter_map(|(id, &(received, sent))| {
            before.get(id).map(|&(old_received, old_sent)| {
                json!({"interfaceId": id, "receivedBytes": received.checked_sub(old_received), "sentBytes": sent.checked_sub(old_sent)})
            })
        }).collect::<Vec<_>>()),
        _ => Value::Null,
    }
}

fn probe(adapter: &Adapter, endpoint: Ipv4Addr, connector: &TlsConnector, round: u8) -> Value {
    let before = discovery::read_counters();
    let unbound_before = binding::route_index(None, 0, endpoint).ok();
    let started = Instant::now();
    let mut stage = "configuration";
    let result = (|| -> io::Result<Value> {
        // Re-read identity/IP/index for each probe so an Interface change cannot
        // silently use a stale source address or a recycled index.
        let fresh = adapters()?
            .into_iter()
            .find(|current| current.id == adapter.id)
            .ok_or_else(|| io::Error::other("Interface disappeared"))?;
        if fresh.status != "connected" || fresh.ipv4 != adapter.ipv4 || fresh.index != adapter.index
        {
            return Err(io::Error::other(
                "Interface configuration changed; rerun discovery",
            ));
        }
        let source = fresh
            .ipv4
            .ok_or_else(|| io::Error::other("Missing source IPv4"))?;
        let index = fresh
            .index
            .ok_or_else(|| io::Error::other("Missing interface index"))?;
        stage = "route";
        let route = binding::route_index(Some(source), index, endpoint)?;
        if route != index {
            return Err(io::Error::other("Constrained route index mismatch"));
        }
        stage = "bound_tcp";
        let tcp = binding::connect(
            source,
            index,
            SocketAddrV4::new(endpoint, 443),
            CONNECT_TIMEOUT,
        )?;
        let local_address = tcp.local_addr()?;
        let tcp_ms = started.elapsed().as_millis();
        stage = "tls";
        let tls_started = Instant::now();
        // Native TLS verifies the certificate and hostname; no insecure bypass.
        let mut tls = connector
            .connect(
                HOST,
                binding::DeadlineStream {
                    stream: tcp,
                    deadline: started + SOCKET_DEADLINE,
                },
            )
            .map_err(|error| io::Error::other(format!("TLS handshake failed: {error}")))?;
        let tls_ms = tls_started.elapsed().as_millis();
        stage = "https";
        write!(
            tls,
            "GET / HTTP/1.1\r\nHost: {HOST}\r\nConnection: close\r\nAccept: text/plain\r\nAccept-Encoding: identity\r\nUser-Agent: TwinEther-Binding-Spike/0.1\r\n\r\n"
        )?;
        tls.flush()?;
        let public_ip = http::read_public_ip(&mut tls)?;
        Ok(
            json!({"publicIp": public_ip, "localAddress": local_address, "socketOptionReadbackMatched": true,
            "constrainedRouteIndex": route, "tcpConnectMs": tcp_ms, "tlsHandshakeMs": tls_ms}),
        )
    })();
    // Counters are supporting evidence only: other applications may contribute.
    thread::sleep(Duration::from_millis(100));
    let after = discovery::read_counters();
    let mut output = json!({"interfaceId": adapter.id, "name": adapter.name, "sourceIpv4": adapter.ipv4,
        "interfaceIndex": adapter.index, "round": round, "success": result.is_ok(),
        "elapsedMs": started.elapsed().as_millis(), "unboundRouteIndexBefore": unbound_before,
        "unboundRouteIndexAfter": binding::route_index(None, 0, endpoint).ok(),
        "counterDelta": counter_delta(&before, &after), "counterEvidence": "supporting_only"});
    match result {
        Ok(details) => output["details"] = details,
        Err(error) => {
            output["error"] = json!({"stage": stage, "message": error.to_string(), "osCode": error.raw_os_error()})
        }
    }
    output
}

fn run(options: Options) -> io::Result<bool> {
    let available = adapters()?;
    if options == Options::List {
        println!(
            "{}",
            serde_json::to_string_pretty(&json!({"interfaces": available, "outboundProbes": 0}))?
        );
        return Ok(true);
    }
    let Options::Probe { ids, all, repeat } = options else {
        unreachable!()
    };
    let selected = select(available, &ids, all)?;
    let endpoint = resolve()?;
    let connector = TlsConnector::new().map_err(io::Error::other)?;
    let mut results = Vec::new();
    for round in 1..=repeat {
        for adapter in &selected {
            eprintln!(
                "Round {round}/{repeat}: {} (bound IPv4 TCP + HTTPS)",
                adapter.name
            );
            results.push(probe(adapter, endpoint, &connector, round));
        }
    }
    let distinct: BTreeSet<_> = results
        .iter()
        .filter_map(|probe| probe.get("details")?.get("publicIp")?.as_str())
        .collect();
    let success = results.iter().all(|probe| probe["success"] == true);
    let report = json!({"schemaVersion": 1, "timestamp": OffsetDateTime::now_utc().format(&Rfc3339).map_err(io::Error::other)?,
        "endpoint": format!("https://{HOST}/"), "resolvedIpv4": endpoint, "interfaces": selected,
        "results": results, "distinctPublicIpCount": distinct.len(), "allProbesSucceeded": success,
        "decisionGate": "pending", "gatePassed": false,
        "remainingEvidence": ["two active interfaces on different ISPs", "per-interface packet capture/counter corroboration", "repeat after switching default route in both directions"],
        "notes": ["No route or Interface Metric was modified", "A successful single-interface result does not prove dual-ISP binding", "OS DNS resolution is shared across probes", "Latency includes TCP/TLS/HTTPS; it is not ICMP ping"]});
    println!("{}", serde_json::to_string_pretty(&report)?);
    Ok(success)
}

fn main() -> ExitCode {
    match options(std::env::args().skip(1)) {
        Ok(Options::Help) => {
            println!("{HELP}");
            ExitCode::SUCCESS
        }
        Ok(options) => match run(options) {
            Ok(true) => ExitCode::SUCCESS,
            Ok(false) => ExitCode::from(1),
            Err(error) => {
                eprintln!("{}", json!({"success": false, "error": error.to_string()}));
                ExitCode::from(1)
            }
        },
        Err(error) => {
            eprintln!("{error}\n\n{HELP}");
            ExitCode::from(2)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn parse(args: &[&str]) -> Result<Options, String> {
        options(args.iter().map(|s| s.to_string()))
    }
    #[test]
    fn validates_selection_and_bounds_probe_count_before_network_access() {
        assert_eq!(parse(&["--list"]).unwrap(), Options::List);
        for args in [
            vec!["--all", "--repeat", "0"],
            vec!["--all", "--repeat", "6"],
            vec!["--interface", "bad"],
            vec!["--list", "--all"],
            vec!["--repeat", "2"],
            vec!["--unknown"],
        ] {
            assert!(parse(&args).is_err());
        }
        assert!(parse(&["--all", "--repeat", "3"]).is_ok());
    }
    #[test]
    fn invalid_or_disconnected_selection_cannot_fall_back_to_another_interface() {
        let adapter = Adapter {
            id: "a0000000-0000-4000-8000-000000000001".into(),
            name: "test".into(),
            status: "disconnected".into(),
            ipv4: None,
            is_physical: true,
            index: Some(7),
        };
        assert!(
            select(
                vec![adapter.clone()],
                &BTreeSet::from([adapter.id.clone()]),
                false
            )
            .is_err()
        );
        assert!(select(vec![adapter], &BTreeSet::from(["missing".into()]), false).is_err());
    }
}
