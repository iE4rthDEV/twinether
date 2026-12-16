mod captive;
mod discovery;
mod dns;
mod gateway;
mod interface_probe;
mod internet;
mod traffic;

use serde::Deserialize;
use serde_json::{Value, json};
use std::{
    io::{self, BufRead, Write},
    sync::{
        Arc, Mutex,
        atomic::{AtomicU64, Ordering},
        mpsc::{RecvTimeoutError, SyncSender, sync_channel},
    },
    thread,
    time::Instant,
};
use time::{OffsetDateTime, format_description::well_known::Rfc3339};
use traffic::{Monitor, StartMonitoring};

enum Input {
    Line(io::Result<String>),
    Response(Value),
    Closed,
}

#[derive(Deserialize)]
struct Request {
    #[serde(rename = "type")]
    kind: String,
    id: String,
    command: String,
    #[serde(default)]
    payload: Value,
}

fn send(out: &mut impl Write, message: Value) -> io::Result<()> {
    serde_json::to_writer(&mut *out, &message)?;
    out.write_all(b"\n")?;
    out.flush()
}

fn failure(code: &str, message: impl Into<String>) -> Value {
    json!({"success": false, "error": {"code": code, "message": message.into()}})
}

fn discovery_response(request: &Request) -> Value {
    let id = if request.command == "get_interface_details" {
        let Some(id) = request.payload.get("interfaceId").and_then(Value::as_str) else {
            return failure("INVALID_INTERFACE", "interfaceId is required");
        };
        Some(id)
    } else {
        None
    };
    let interfaces = match discovery::list_interfaces() {
        Ok(interfaces) => interfaces,
        Err(error) => return failure("DISCOVERY_FAILED", error.to_string()),
    };
    if let Some(id) = id {
        return match interfaces
            .into_iter()
            .find(|adapter| adapter.id.eq_ignore_ascii_case(id))
        {
            Some(adapter) => json!({"success": true, "data": adapter}),
            None => failure("INVALID_INTERFACE", "Interface not found"),
        };
    }
    json!({"success": true, "data": interfaces})
}

fn timestamp() -> io::Result<String> {
    OffsetDateTime::now_utc()
        .format(&Rfc3339)
        .map_err(io::Error::other)
}

#[derive(Clone, Copy)]
enum ProbeKind {
    Internet,
    Captive,
}

fn probe_workers(
    sender: SyncSender<Input>,
    generation: Arc<AtomicU64>,
    watching: bool,
    kind: ProbeKind,
) -> SyncSender<(String, StartMonitoring, u64, bool)> {
    let (jobs, receiver) = sync_channel::<(String, StartMonitoring, u64, bool)>(4);
    let receiver = Arc::new(Mutex::new(receiver));
    for _ in 0..2 {
        let receiver = receiver.clone();
        let sender = sender.clone();
        let generation = generation.clone();
        thread::spawn(move || {
            let client = match kind {
                ProbeKind::Internet => network_probe::Client::new().ok(),
                ProbeKind::Captive => None,
            };
            loop {
                let job = receiver.lock().unwrap().recv();
                let Ok((id, input, expected, suggest)) = job else {
                    break;
                };
                let current = || generation.load(Ordering::SeqCst) == expected;
                let health = match kind {
                    ProbeKind::Internet => {
                        json!(internet::probe(&input, watching, client.as_ref(), current))
                    }
                    ProbeKind::Captive => json!(captive::probe(&input, watching, suggest, current)),
                };
                let response =
                    json!({"type": "response", "id": id, "success": true, "data": health});
                if sender.send(Input::Response(response)).is_err() {
                    break;
                }
            }
        });
    }
    jobs
}

fn main() -> io::Result<()> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if let [command, id, server, name, expected] = args.as_slice() {
        if command == "verify-portal-dns" && traffic::is_guid(id) {
            let address = expected.parse().map_err(io::Error::other)?;
            println!("{}", dns::probe_portal(id, server, name, Some(address))?);
            return Ok(());
        }
    }
    let mut out = io::stdout().lock();
    send(
        &mut out,
        json!({
            "type": "event", "event": "ready",
            "data": { "version": env!("CARGO_PKG_VERSION") }, "timestamp": timestamp()?
        }),
    )?;

    // stdin can block while the main loop needs to emit a sample. Only the main
    // loop writes stdout, so event and response JSON lines cannot interleave.
    let (sender, receiver) = sync_channel(32);
    let stdin_sender = sender.clone();
    thread::spawn(move || {
        for line in io::stdin().lock().lines() {
            let failed = line.is_err();
            if stdin_sender.send(Input::Line(line)).is_err() || failed {
                return;
            }
        }
        let _ = stdin_sender.send(Input::Closed);
    });
    // A bounded, single probe worker keeps slow network calls off the traffic/stdio loop.
    let local_sender = sender.clone();
    let (gateway_sender, gateway_receiver) = sync_channel::<(String, String, String, Value)>(8);
    thread::spawn(move || {
        for (id, command, interface_id, payload) in gateway_receiver {
            let health = if command == "get_dns_health" {
                dns::probe_interface(&interface_id).map(|health| json!(health))
            } else if command == "get_portal_dns_health" {
                let hostname = payload["hostname"].as_str().unwrap_or_default();
                let server = payload["server"].as_str().unwrap_or_default();
                dns::probe_portal(&interface_id, server, hostname, None).map(|status| json!(status))
            } else {
                gateway::probe_interface(&interface_id).map(|health| json!(health))
            };
            let mut response = match health {
                Ok(health) => json!({"success": true, "data": health}),
                Err(error) => failure("HEALTH_FAILED", error.to_string()),
            };
            response["type"] = json!("response");
            response["id"] = json!(id);
            if local_sender.send(Input::Response(response)).is_err() {
                break;
            }
        }
    });

    let generation = Arc::new(AtomicU64::new(0));
    let watcher = network_probe::routes::Watcher::new();
    let watching = watcher.is_ok();
    // Independent bounded pools keep portal timeouts off HTTPS/local/traffic paths.
    let internet_sender = probe_workers(
        sender.clone(),
        generation.clone(),
        watching,
        ProbeKind::Internet,
    );
    let captive_sender = probe_workers(
        sender.clone(),
        generation.clone(),
        watching,
        ProbeKind::Captive,
    );
    let mut last_route_epoch = network_probe::routes::epoch();
    let mut monitor: Option<Monitor> = None;
    loop {
        let epoch = network_probe::routes::epoch();
        if epoch != last_route_epoch {
            last_route_epoch = epoch;
            if let Some(active) = &monitor {
                send(
                    &mut out,
                    json!({"type": "event", "event": "internet_route_changed", "timestamp": timestamp()?, "data": {"sessionId": active.session_id(), "routeEpoch": epoch}}),
                )?;
            }
        }
        let input = if let Some(active) = &mut monitor {
            let remaining = active.next.saturating_duration_since(Instant::now());
            if remaining.is_zero() {
                send(
                    &mut out,
                    json!({
                        "type": "event", "event": "monitoring_update",
                        "timestamp": timestamp()?, "data": active.sample()
                    }),
                )?;
                continue;
            }
            match receiver.recv_timeout(remaining) {
                Ok(input) => input,
                Err(RecvTimeoutError::Timeout) => continue,
                Err(RecvTimeoutError::Disconnected) => break,
            }
        } else {
            match receiver.recv() {
                Ok(input) => input,
                Err(_) => break,
            }
        };
        let line = match input {
            Input::Line(line) => line?,
            Input::Response(response) => {
                send(&mut out, response)?;
                continue;
            }
            Input::Closed => break,
        };
        let request: Request = match serde_json::from_str(&line) {
            Ok(request) => request,
            Err(error) => {
                eprintln!("Invalid JSONL request: {error}");
                continue;
            }
        };
        let shutdown = request.kind == "command" && request.command == "shutdown";
        let response = match (request.kind.as_str(), request.command.as_str()) {
            ("command", "ping") => json!({"success": true, "data": "pong"}),
            ("command", "shutdown") => json!({"success": true}),
            ("command", "get_network_interfaces" | "get_interface_details") => {
                discovery_response(&request)
            }
            ("command", "get_gateway_health" | "get_dns_health" | "get_portal_dns_health") => {
                match request.payload.get("interfaceId").and_then(Value::as_str) {
                    Some(id) if traffic::is_guid(id) => {
                        if gateway_sender
                            .try_send((
                                request.id.clone(),
                                request.command.clone(),
                                id.to_owned(),
                                request.payload.clone(),
                            ))
                            .is_ok()
                        {
                            continue;
                        }
                        failure("GATEWAY_BUSY", "Gateway probe queue is full")
                    }
                    _ => failure("INVALID_INTERFACE", "Provide an adapter GUID"),
                }
            }
            ("command", "inspect_captive_portal") => {
                match request.payload.get("interfaceId").and_then(Value::as_str) {
                    Some(id) if traffic::is_guid(id) => {
                        let input = StartMonitoring {
                            session_id: request.id.clone(),
                            interface_ids: vec![id.to_ascii_lowercase()],
                        };
                        if captive_sender
                            .try_send((
                                request.id.clone(),
                                input,
                                generation.load(Ordering::SeqCst),
                                true,
                            ))
                            .is_ok()
                        {
                            continue;
                        }
                        failure("INTERNET_BUSY", "Portal probe queue is full")
                    }
                    _ => failure("INVALID_INTERFACE", "Provide an adapter GUID"),
                }
            }
            ("command", "get_internet_health" | "get_captive_portal") => {
                let probe_sender = if request.command == "get_captive_portal" {
                    &captive_sender
                } else {
                    &internet_sender
                };
                match serde_json::from_value::<StartMonitoring>(request.payload) {
                    Ok(mut input)
                        if input.interface_ids.len() == 1
                            && monitor
                                .as_ref()
                                .is_some_and(|active| active.accepts_health(&input)) =>
                    {
                        input.interface_ids = input
                            .interface_ids
                            .into_iter()
                            .map(|id| id.to_ascii_lowercase())
                            .collect();
                        input.interface_ids.sort();
                        input.interface_ids.dedup();
                        if probe_sender
                            .try_send((
                                request.id.clone(),
                                input,
                                generation.load(Ordering::SeqCst),
                                false,
                            ))
                            .is_ok()
                        {
                            continue;
                        }
                        failure("INTERNET_BUSY", "Internet probe queue is full")
                    }
                    _ => failure(
                        "NOT_MONITORING",
                        "Internet health requires the current monitored session and one interface",
                    ),
                }
            }
            ("command", "start_monitoring") => {
                match serde_json::from_value::<StartMonitoring>(request.payload) {
                    Ok(input) => match Monitor::start(input) {
                        Ok(active) => {
                            generation.fetch_add(1, Ordering::SeqCst);
                            monitor = Some(active);
                            json!({"success": true})
                        }
                        Err(message) => failure("INVALID_SELECTION", message),
                    },
                    Err(_) => failure("INVALID_SELECTION", "Invalid monitoring payload"),
                }
            }
            ("command", "stop_monitoring") => {
                generation.fetch_add(1, Ordering::SeqCst);
                monitor = None;
                json!({"success": true})
            }
            _ => failure("UNKNOWN_COMMAND", "Unsupported command"),
        };
        let mut response = response;
        response["type"] = json!("response");
        response["id"] = json!(request.id);
        send(&mut out, response)?;
        if shutdown {
            generation.fetch_add(1, Ordering::SeqCst);
            break;
        }
    }
    Ok(())
}
