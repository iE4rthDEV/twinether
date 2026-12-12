use crate::discovery;
use network_probe::{binding, dns, routes};
use std::{
    io,
    net::{Ipv4Addr, SocketAddrV4},
};

pub struct Outcome<T> {
    pub status: &'static str,
    pub reason: &'static str,
    pub value: Option<T>,
    pub route_epoch: u64,
    pub classification: &'static str,
    pub source_ip: Option<String>,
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

fn finish<T>(outcome: &mut Outcome<T>, result: io::Result<T>, stable: bool, current: bool) {
    outcome.value = None;
    if !current {
        outcome.classification = "unknown";
        outcome.status = "unknown";
        outcome.reason = "session_changed";
    } else if !stable {
        outcome.classification = "unknown";
        outcome.status = "unknown";
        outcome.reason = "route_changed";
    } else {
        match result {
            Ok(value) => {
                outcome.classification = "success";
                outcome.status = "ok";
                outcome.reason = "interface_bound";
                outcome.value = Some(value);
            }
            Err(error) => {
                outcome.classification = network_probe::failure::classification(&error);
                if let Some(reason) = network_probe::failure::reason(&error) {
                    outcome.reason = reason;
                }
                outcome.status = if matches!(
                    error.kind(),
                    io::ErrorKind::TimedOut | io::ErrorKind::WouldBlock
                ) {
                    "timeout"
                } else {
                    "probe_failed"
                };
            }
        }
    }
}

// DNS and transport are constrained to the selected interface. Session, route
// epoch and source are checked again before accepting either HTTP or HTTPS.
pub fn run<T>(
    id: &str,
    host: &str,
    watching: bool,
    current: impl Fn() -> bool,
    execute: impl FnOnce(Ipv4Addr, u32, Ipv4Addr, &dyn Fn() -> bool) -> io::Result<T>,
) -> Outcome<T> {
    let mut outcome = Outcome {
        status: "unknown",
        reason: "awaiting_probe",
        value: None,
        route_epoch: routes::epoch(),
        classification: "unknown",
        source_ip: None,
    };
    if !current() {
        outcome.reason = "session_changed";
        return outcome;
    }
    let adapters = match discovery::list_interfaces() {
        Ok(value) => value,
        Err(_) => {
            outcome.reason = "discovery_failed";
            return outcome;
        }
    };
    let adapter = adapters.iter().find(|a| a.id.eq_ignore_ascii_case(id));
    let (status, source, index) = adapter
        .map(|a| {
            (
                Some(a.status),
                a.ipv4.as_deref().and_then(|ip| ip.parse().ok()),
                binding::interface_index(&a.id).ok(),
            )
        })
        .unwrap_or((None, None, None));
    (outcome.status, outcome.reason) = classify(status, source, index);
    if outcome.status != "checking" {
        return outcome;
    }
    outcome.status = "unknown";
    if !watching {
        outcome.reason = "route_watch_unavailable";
        return outcome;
    }
    let source = source.unwrap();
    outcome.source_ip = Some(source.to_string());
    let index = index.unwrap();
    let server = adapter
        .unwrap()
        .dns
        .iter()
        .find_map(|ip| ip.parse::<Ipv4Addr>().ok())
        .filter(|ip| !ip.is_unspecified());
    let Some(server) = server else {
        outcome.reason = "no_ipv4_dns";
        return outcome;
    };
    let epoch = routes::epoch();
    let still_current = || current() && routes::epoch() == epoch;
    let answer = dns::query(
        source,
        index,
        SocketAddrV4::new(server, 53),
        host,
        still_current,
    );
    outcome.route_epoch = routes::epoch();
    if !current() {
        outcome.reason = "session_changed";
        return outcome;
    }
    if outcome.route_epoch != epoch {
        outcome.reason = "route_changed";
        return outcome;
    }
    let endpoint = match answer {
        Ok(answer) if !answer.truncated && answer.code == 0 && !answer.addresses.is_empty() => {
            answer.addresses[0]
        }
        result => {
            outcome.classification = match &result {
                Ok(_) => "network_failure",
                Err(error) => network_probe::failure::classification(error),
            };
            outcome.status = match result {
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
            outcome.reason = "endpoint_dns_failed";
            return outcome;
        }
    };
    let before = match routes::select_from(source, index, endpoint) {
        Ok(route) if route.index == index && route.source == source => route,
        _ => {
            outcome.reason = "no_route";
            return outcome;
        }
    };
    let result = execute(source, index, endpoint, &still_current);
    let after = routes::select_from(source, index, endpoint);
    outcome.route_epoch = routes::epoch();
    let source_stable = discovery::list_interfaces().ok().is_some_and(|adapters| {
        adapters.iter().any(|a| {
            a.id.eq_ignore_ascii_case(id)
                && a.status == "connected"
                && a.ipv4.as_deref().and_then(|ip| ip.parse::<Ipv4Addr>().ok()) == Some(source)
                && binding::interface_index(&a.id).ok() == Some(index)
        })
    });
    let stable = source_stable
        && after
            .as_ref()
            .is_ok_and(|after| routes::unchanged(&before, after, epoch, outcome.route_epoch));
    outcome.reason = "request_failed";
    finish(&mut outcome, result, stable, current());
    outcome
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn eligible_interfaces_need_known_link_source_and_index_not_default_route_ownership() {
        let source = Some(Ipv4Addr::new(192, 0, 2, 2));
        for index in [7, 8] {
            assert_eq!(
                classify(Some("connected"), source, Some(index)).0,
                "checking"
            );
        }
        assert_eq!(
            classify(Some("disconnected"), source, Some(7)).0,
            "disconnected"
        );
        assert_eq!(classify(Some("connected"), None, Some(7)).0, "unsupported");
        assert_eq!(
            classify(Some("connected"), Some(Ipv4Addr::LOCALHOST), Some(1)).0,
            "unsupported"
        );
        assert_eq!(classify(Some("connected"), source, Some(0)).0, "unknown");
    }
    #[test]
    fn session_or_route_changes_discard_both_transport_success_and_failure() {
        let mut outcome = Outcome {
            status: "unknown",
            reason: "request_failed",
            value: None,
            route_epoch: 0,
            classification: "unknown",
            source_ip: None,
        };
        finish(&mut outcome, Ok(20), true, true);
        assert_eq!((outcome.status, outcome.value), ("ok", Some(20)));
        finish(&mut outcome, Ok(20), false, true);
        assert_eq!((outcome.reason, outcome.value), ("route_changed", None));
        finish(&mut outcome, Ok(20), true, false);
        assert_eq!((outcome.reason, outcome.value), ("session_changed", None));
        finish(
            &mut outcome,
            Err(io::ErrorKind::TimedOut.into()),
            false,
            true,
        );
        assert_eq!(outcome.status, "unknown");
    }
}
