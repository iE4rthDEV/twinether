use crate::discovery;
use network_probe::{binding, dns};
use serde::Serialize;
use std::{
    io,
    net::{Ipv4Addr, SocketAddrV4},
    time::Instant,
};
use time::OffsetDateTime;

pub fn probe_portal(
    id: &str,
    server: &str,
    hostname: &str,
    expected: Option<Ipv4Addr>,
) -> io::Result<&'static str> {
    if !network_probe::http::dns_hostname(hostname) {
        return Err(io::ErrorKind::InvalidInput.into());
    }
    let server: Ipv4Addr = server.parse().map_err(io::Error::other)?;
    let adapter = discovery::list_interfaces()?
        .into_iter()
        .find(|item| item.id.eq_ignore_ascii_case(id) && item.status == "connected");
    let Some(source) = adapter.and_then(|item| item.ipv4?.parse::<Ipv4Addr>().ok()) else {
        return Ok("unknown");
    };
    let index = binding::interface_index(id)?;
    if binding::route_index(None, 0, server)? != index {
        return Ok("unknown");
    }
    let answer = dns::query(
        source,
        index,
        SocketAddrV4::new(server, 53),
        hostname,
        || true,
    );
    if binding::route_index(None, 0, server)? != index
        || !discovery::list_interfaces()?.iter().any(|item| {
            item.id.eq_ignore_ascii_case(id)
                && item.status == "connected"
                && item.ipv4.as_deref().and_then(|v| v.parse().ok()) == Some(source)
        })
    {
        return Ok("unknown");
    }
    Ok(match answer {
        Ok(answer)
            if !answer.truncated
                && answer.code == 0
                && expected.map_or(!answer.addresses.is_empty(), |address| {
                    answer.addresses.contains(&address)
                }) =>
        {
            "resolved"
        }
        Ok(answer) if !answer.truncated && (answer.code == 0 || answer.code == 3) => {
            "no_ipv4_answer"
        }
        _ => "unknown",
    })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsHealth {
    interface_id: String,
    source_ip: Option<String>,
    server: Option<String>,
    probe_name: &'static str,
    status: &'static str,
    latency_ms: Option<u32>,
    checked_at: i64,
    response_code: Option<u8>,
}

pub fn probe_interface(id: &str) -> io::Result<DnsHealth> {
    let adapter = discovery::list_interfaces()?
        .into_iter()
        .find(|adapter| adapter.id.eq_ignore_ascii_case(id))
        .ok_or_else(|| io::Error::new(io::ErrorKind::NotFound, "Interface not found"))?;
    let source = adapter
        .ipv4
        .as_deref()
        .and_then(|ip| ip.parse::<Ipv4Addr>().ok());
    // Probe the first configured IPv4 resolver, not the OS/default resolver.
    let server = adapter
        .dns
        .iter()
        .find_map(|ip| ip.parse::<Ipv4Addr>().ok());
    let mut health = DnsHealth {
        interface_id: adapter.id,
        source_ip: adapter.ipv4,
        server: server.map(|ip| ip.to_string()),
        probe_name: "example.com",
        status: "error",
        latency_ms: None,
        checked_at: 0,
        response_code: None,
    };
    if adapter.status == "unknown" {
        health.status = "unknown";
    } else if adapter.status != "connected" {
        health.status = "disconnected";
    } else if source.is_none() {
        health.status = "no_ipv4";
    } else if adapter.dns.is_empty() {
        health.status = "no_dns";
    } else if server.is_none() {
        health.status = "unsupported";
    } else {
        let started = Instant::now();
        match binding::interface_index(&health.interface_id).and_then(|index| {
            dns::query(
                source.unwrap(),
                index,
                SocketAddrV4::new(server.unwrap(), 53),
                "example.com",
                || true,
            )
        }) {
            Ok(answer) => {
                let code = answer.code;
                let has_answer = !answer.addresses.is_empty();
                let truncated = answer.truncated;
                health.response_code = Some(code);
                health.status = if truncated {
                    "truncated"
                } else if code == 0 && has_answer {
                    "reachable"
                } else {
                    "resolution_failed"
                };
                health.latency_ms = Some(started.elapsed().as_millis() as u32);
            }
            Err(error) => {
                health.status = match error.kind() {
                    io::ErrorKind::TimedOut | io::ErrorKind::WouldBlock => "no_reply",
                    _ => "error",
                };
            }
        }
    }
    health.checked_at = (OffsetDateTime::now_utc().unix_timestamp_nanos() / 1_000_000) as i64;
    Ok(health)
}
