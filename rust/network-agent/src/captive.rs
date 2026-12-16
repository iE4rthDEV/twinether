use crate::{interface_probe, traffic::StartMonitoring};
use network_probe::captive;
use serde::Serialize;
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
    http_status: Option<u16>,
    checked_at: i64,
    source_ip: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    portal_hostname: Option<String>,
}

fn classify(
    result: &interface_probe::Outcome<captive::Detection>,
) -> (&'static str, &'static str, Option<u16>) {
    match result.value.as_ref() {
        Some(detection) => (
            detection.status,
            detection.reason,
            Some(detection.http_status),
        ),
        None => (
            if matches!(result.status, "disconnected" | "unsupported") {
                result.status
            } else {
                "unknown"
            },
            if result.status == "timeout" {
                "request_timeout"
            } else {
                result.reason
            },
            None,
        ),
    }
}

pub fn probe(
    input: &StartMonitoring,
    watching: bool,
    suggest: bool,
    current: impl Fn() -> bool,
) -> Update {
    let id = &input.interface_ids[0];
    let result = interface_probe::run(
        id,
        captive::HOST,
        watching,
        current,
        |source, index, endpoint, current| captive::request(source, index, endpoint, current),
    );
    let (status, reason, http_status) = classify(&result);
    Update {
        session_id: input.session_id.clone(),
        endpoint: captive::ENDPOINT,
        scope: "per_interface",
        route_epoch: result.route_epoch,
        samples: vec![Sample {
            interface_id: id.clone(),
            status,
            reason,
            http_status,
            checked_at: (OffsetDateTime::now_utc().unix_timestamp_nanos() / 1_000_000) as i64,
            source_ip: result.source_ip,
            portal_hostname: if suggest {
                result.value.and_then(|detection| detection.portal_hostname)
            } else {
                None
            },
        }],
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn endpoint_and_dns_failures_never_mean_login_required_or_offline() {
        for status in ["timeout", "probe_failed", "unknown"] {
            let result = interface_probe::Outcome {
                status,
                reason: "endpoint_dns_failed",
                value: None,
                route_epoch: 0,
                classification: "unknown",
                source_ip: None,
            };
            assert_eq!(classify(&result).0, "unknown");
            assert_eq!(classify(&result).2, None);
        }
        for status in ["disconnected", "unsupported"] {
            let result = interface_probe::Outcome {
                status,
                reason: "adapter_offline",
                value: None,
                route_epoch: 0,
                classification: "unknown",
                source_ip: None,
            };
            assert_eq!(classify(&result).0, status);
        }
        let result = interface_probe::Outcome {
            status: "ok",
            reason: "interface_bound",
            value: Some(captive::Detection {
                status: "login_required",
                reason: "http_redirect",
                http_status: 302,
                portal_hostname: None,
            }),
            route_epoch: 1,
            classification: "unknown",
            source_ip: None,
        };
        assert_eq!(
            classify(&result),
            ("login_required", "http_redirect", Some(302))
        );
    }
}
