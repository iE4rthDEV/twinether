use crate::{discovery, traffic::StartMonitoring};
use network_probe::{Client, ENDPOINT, binding, resolve_endpoint, routes};
use serde::Serialize;
use std::{io, net::Ipv4Addr};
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
            scope: "default_route",
            route_epoch: routes::epoch(),
            samples: input
                .interface_ids
                .iter()
                .map(|id| Sample {
                    interface_id: id.clone(),
                    status: "unknown",
                    reason: "awaiting_route",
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
    route_index: u32,
    route_source: Ipv4Addr,
) -> (&'static str, &'static str) {
    match status {
        None => return ("unknown", "interface_missing"),
        Some("unknown") => return ("unknown", "adapter_unknown"),
        Some("connected") => {}
        _ => return ("disconnected", "adapter_offline"),
    }
    if source.is_none() {
        return ("unsupported", "ipv4_required");
    }
    let Some(index) = index else {
        return ("unknown", "index_unavailable");
    };
    if index != route_index {
        return ("not_checked", "not_default_route");
    }
    if source != Some(route_source) {
        return ("unknown", "source_mismatch");
    }
    ("checking", "default_route")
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
                sample.reason = "default_route";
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
    if !watching {
        update.unknown("route_watch_unavailable");
        return update;
    }
    let Some(client) = client else {
        update.unknown("tls_unavailable");
        return update;
    };
    let endpoint = match resolve_endpoint() {
        Ok(endpoint) => endpoint,
        Err(_) => {
            update.unknown("endpoint_dns_failed");
            return update;
        }
    };
    if !current() {
        update.unknown("session_changed");
        return update;
    }
    let before_epoch = routes::epoch();
    let before = match routes::select(endpoint) {
        Ok(route) => route,
        Err(_) => {
            update.unknown("no_route");
            return update;
        }
    };
    let adapters = match discovery::list_interfaces() {
        Ok(adapters) => adapters,
        Err(_) => {
            update.unknown("discovery_failed");
            return update;
        }
    };
    for sample in &mut update.samples {
        let adapter = adapters
            .iter()
            .find(|adapter| adapter.id.eq_ignore_ascii_case(&sample.interface_id));
        let (status, source, index) = adapter
            .map(|adapter| {
                (
                    Some(adapter.status),
                    adapter.ipv4.as_deref().and_then(|ip| ip.parse().ok()),
                    binding::interface_index(&adapter.id).ok(),
                )
            })
            .unwrap_or((None, None, None));
        (sample.status, sample.reason) =
            classify(status, source, index, before.index, before.source);
    }
    let candidates: Vec<_> = update
        .samples
        .iter()
        .enumerate()
        .filter_map(|(i, sample)| (sample.status == "checking").then_some(i))
        .collect();
    if candidates.len() > 1 {
        update.unknown("ambiguous_interface");
        return update;
    }
    let Some(&position) = candidates.first() else {
        return update;
    };
    if !current() {
        update.unknown("session_changed");
        return update;
    }
    if routes::epoch() != before_epoch {
        update.unknown("route_changed");
        return update;
    }
    // Only the monitored Interface selected by Windows gets a network request.
    // Other Interfaces retain Not Checked, with no borrowed result from this one.
    let result = client.https_latency(before.source, before.index, endpoint, || {
        current() && routes::epoch() == before_epoch
    });
    let after = routes::select(endpoint);
    let after_epoch = routes::epoch();
    let source_still_matches = discovery::list_interfaces().ok().is_some_and(|adapters| {
        adapters.iter().any(|adapter| {
            adapter
                .id
                .eq_ignore_ascii_case(&update.samples[position].interface_id)
                && adapter.status == "connected"
                && adapter
                    .ipv4
                    .as_deref()
                    .and_then(|ip| ip.parse::<Ipv4Addr>().ok())
                    == Some(before.source)
                && binding::interface_index(&adapter.id).ok() == Some(before.index)
        })
    });
    let stable = source_still_matches
        && after
            .as_ref()
            .is_ok_and(|after| routes::unchanged(&before, after, before_epoch, after_epoch));
    finish(&mut update.samples[position], result, stable, current());
    update.route_epoch = after_epoch;
    if !stable {
        update.unknown("route_changed");
    }
    update
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_current_route_and_matching_source_are_eligible() {
        let source = Ipv4Addr::new(192, 0, 2, 2);
        assert_eq!(
            classify(Some("connected"), Some(source), Some(7), 7, source),
            ("checking", "default_route")
        );
        assert_eq!(
            classify(Some("connected"), Some(source), Some(8), 7, source),
            ("not_checked", "not_default_route")
        );
        assert_eq!(
            classify(
                Some("connected"),
                Some(Ipv4Addr::LOCALHOST),
                Some(7),
                7,
                source
            ),
            ("unknown", "source_mismatch")
        );
        assert_eq!(
            classify(Some("disconnected"), Some(source), Some(7), 7, source).0,
            "disconnected"
        );
    }
    #[test]
    fn route_or_session_change_discards_success_and_latency() {
        let mut sample = Sample {
            interface_id: "test".into(),
            status: "checking",
            reason: "default_route",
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
