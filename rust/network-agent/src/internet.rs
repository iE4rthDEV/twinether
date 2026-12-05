use crate::{discovery, traffic::StartMonitoring};
use network_probe::{Client, ENDPOINT, HOST, binding, dns, routes};
use serde::Serialize;
use std::{
    io,
    net::{Ipv4Addr, SocketAddrV4},
};
use time::OffsetDateTime;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Update {
    session_id: String,
    endpoint: &'static str,
    scope: &'static str,
    route_epoch: u64,
    samples: Vec<Sample>,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Sample {
    interface_id: String,
    status: &'static str,
    reason: &'static str,
    https_latency_ms: Option<u32>,
    checked_at: i64,
}
fn now() -> i64 {
    (OffsetDateTime::now_utc().unix_timestamp_nanos() / 1_000_000) as i64
}
impl Update {
    fn new(input: &StartMonitoring) -> Self {
        Self {
            session_id: input.session_id.clone(),
            endpoint: ENDPOINT,
            scope: "per_interface",
            route_epoch: routes::epoch(),
            samples: input
                .interface_ids
                .iter()
                .map(|id| Sample {
                    interface_id: id.clone(),
                    status: "unknown",
                    reason: "awaiting_probe",
                    https_latency_ms: None,
                    checked_at: now(),
                })
                .collect(),
        }
    }
    fn unknown(&mut self, reason: &'static str) {
        self.route_epoch = routes::epoch();
        for sample in &mut self.samples {
            sample.status = "unknown";
            sample.reason = reason;
            sample.https_latency_ms = None;
            sample.checked_at = now();
        }
    }
}

fn classify(
    status: Option<&str>,
    source: Option<Ipv4Addr>,
    index: Option<u32>,
) -> (&'static str, &'static str) {
    match status {
        None => return ("unknown", "interface_missing"),
        Some("unknown") => return ("unknown", "adapter_unknown"),
        Some("connected") => {}
        _ => return ("disconnected", "adapter_offline"),
    }
    let Some(source) = source else {
        return ("unsupported", "ipv4_required");
    };
    if source.is_loopback()
        || source.is_unspecified()
        || source.is_link_local()
        || source.is_multicast()
        || source == Ipv4Addr::BROADCAST
    {
        return ("unsupported", "local_interface");
    }
    if index.is_none_or(|index| index == 0) {
        return ("unknown", "index_unavailable");
    }
    ("checking", "interface_bound")
}

fn finish(sample: &mut Sample, result: io::Result<u32>, stable: bool, current: bool) {
    sample.checked_at = now();
    sample.https_latency_ms = None;
    if !current {
        sample.status = "unknown";
        sample.reason = "session_changed";
    } else if !stable {
        sample.status = "unknown";
        sample.reason = "route_changed";
    } else {
        match result {
            Ok(latency) => {
                sample.status = "ok";
                sample.reason = "interface_bound";
                sample.https_latency_ms = Some(latency);
            }
            Err(error) => {
                sample.status = if matches!(
                    error.kind(),
                    io::ErrorKind::TimedOut | io::ErrorKind::WouldBlock
                ) {
                    "timeout"
                } else {
                    "probe_failed"
                };
                sample.reason = "https_failed";
            }
        }
    }
}

pub fn probe(
    input: &StartMonitoring,
    watching: bool,
    client: Option<&Client>,
    current: impl Fn() -> bool,
) -> Update {
    let mut update = Update::new(input);
    if !current() {
        update.unknown("session_changed");
        return update;
    }
    let adapters = match discovery::list_interfaces() {
        Ok(adapters) => adapters,
        Err(_) => {
            update.unknown("discovery_failed");
            return update;
        }
    };
    let Some(sample) = update.samples.first_mut() else {
        return update;
    };
    let adapter = adapters
        .iter()
        .find(|a| a.id.eq_ignore_ascii_case(&sample.interface_id));
    let (status, source, index) = adapter
        .map(|a| {
            (
                Some(a.status),
                a.ipv4.as_deref().and_then(|ip| ip.parse().ok()),
                binding::interface_index(&a.id).ok(),
            )
        })
        .unwrap_or((None, None, None));
    (sample.status, sample.reason) = classify(status, source, index);
    if sample.status != "checking" {
        return update;
    }
    if !watching {
        update.unknown("route_watch_unavailable");
        return update;
    }
    let Some(client) = client else {
        update.unknown("tls_unavailable");
        return update;
    };
    let source = source.unwrap();
    let index = index.unwrap();
    let server = adapter
        .unwrap()
        .dns
        .iter()
        .find_map(|ip| ip.parse::<Ipv4Addr>().ok())
        .filter(|ip| !ip.is_unspecified());
    let Some(server) = server else {
        update.unknown("no_ipv4_dns");
        return update;
    };
    let epoch = routes::epoch();
    let still_current = || current() && routes::epoch() == epoch;
    // Resolve through this interface too; a dead default DNS path must not poison another link.
    let answer = dns::query(
        source,
        index,
        SocketAddrV4::new(server, 53),
        HOST,
        still_current,
    );
    if !current() {
        update.unknown("session_changed");
        return update;
    }
    if routes::epoch() != epoch {
        update.unknown("route_changed");
        return update;
    }
    let endpoint = match answer {
        Ok(answer) if !answer.truncated && answer.code == 0 && !answer.addresses.is_empty() => {
            answer.addresses[0]
        }
        result => {
            update.samples[0].status = match &result {
                Err(error)
                    if matches!(
                        error.kind(),
                        io::ErrorKind::TimedOut | io::ErrorKind::WouldBlock
                    ) =>
                {
                    "timeout"
                }
                _ => "probe_failed",
            };
            update.samples[0].reason = "endpoint_dns_failed";
            update.samples[0].checked_at = now();
            return update;
        }
    };
    let before = match routes::select_from(source, index, endpoint) {
        Ok(route) if route.index == index && route.source == source => route,
        _ => {
            update.unknown("no_route");
            return update;
        }
    };
    let result = client.https_latency(source, index, endpoint, still_current);
    let after = routes::select_from(source, index, endpoint);
    let after_epoch = routes::epoch();
    let source_stable = discovery::list_interfaces().ok().is_some_and(|adapters| {
        adapters.iter().any(|a| {
            a.id.eq_ignore_ascii_case(&update.samples[0].interface_id)
                && a.status == "connected"
                && a.ipv4.as_deref().and_then(|ip| ip.parse::<Ipv4Addr>().ok()) == Some(source)
                && binding::interface_index(&a.id).ok() == Some(index)
        })
    });
    let stable = source_stable
        && after
            .as_ref()
            .is_ok_and(|after| routes::unchanged(&before, after, epoch, after_epoch));
    finish(&mut update.samples[0], result, stable, current());
    update.route_epoch = after_epoch;
    update
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn every_configured_interface_is_eligible_without_default_route_filtering() {
        let source = Some(Ipv4Addr::new(192, 0, 2, 2));
        assert_eq!(
            classify(Some("connected"), source, Some(7)),
            ("checking", "interface_bound")
        );
        assert_eq!(
            classify(Some("connected"), source, Some(8)),
            ("checking", "interface_bound")
        );
        assert_eq!(
            classify(Some("disconnected"), source, Some(7)).0,
            "disconnected"
        );
        assert_eq!(classify(Some("connected"), None, Some(7)).0, "unsupported");
        assert_eq!(
            classify(Some("connected"), Some(Ipv4Addr::LOCALHOST), Some(1)),
            ("unsupported", "local_interface")
        );
        assert_eq!(classify(Some("connected"), source, Some(0)).0, "unknown");
    }
    #[test]
    fn route_or_session_change_discards_success_and_latency() {
        let mut sample = Sample {
            interface_id: "test".into(),
            status: "checking",
            reason: "interface_bound",
            https_latency_ms: None,
            checked_at: 0,
        };
        finish(&mut sample, Ok(20), true, true);
        assert_eq!((sample.status, sample.https_latency_ms), ("ok", Some(20)));
        finish(&mut sample, Ok(20), false, true);
        assert_eq!(
            (sample.status, sample.reason, sample.https_latency_ms),
            ("unknown", "route_changed", None)
        );
        finish(&mut sample, Ok(20), true, false);
        assert_eq!((sample.status, sample.https_latency_ms), ("unknown", None));
        finish(&mut sample, Err(io::ErrorKind::TimedOut.into()), true, true);
        assert_eq!((sample.status, sample.https_latency_ms), ("timeout", None));
    }
}
