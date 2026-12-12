use crate::{interface_probe, traffic::StartMonitoring};
use network_probe::{Client, ENDPOINT, HOST};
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
    https_latency_ms: Option<u32>,
    checked_at: i64,
    classification: &'static str,
    source_ip: Option<String>,
}

pub fn probe(
    input: &StartMonitoring,
    watching: bool,
    client: Option<&Client>,
    current: impl Fn() -> bool,
) -> Update {
    let id = &input.interface_ids[0];
    let result = interface_probe::run(
        id,
        HOST,
        watching,
        current,
        |source, index, endpoint, current| {
            client
                .ok_or_else(|| std::io::Error::other("TLS unavailable"))?
                .https_latency(source, index, endpoint, current)
        },
    );
    let (status, reason) =
        if client.is_none() && result.status != "disconnected" && result.status != "unsupported" {
            ("unknown", "tls_unavailable")
        } else {
            (
                result.status,
                if result.reason == "request_failed" {
                    "https_failed"
                } else {
                    result.reason
                },
            )
        };
    Update {
        session_id: input.session_id.clone(),
        endpoint: ENDPOINT,
        scope: "per_interface",
        route_epoch: result.route_epoch,
        samples: vec![Sample {
            interface_id: id.clone(),
            status,
            reason,
            https_latency_ms: result.value,
            checked_at: (OffsetDateTime::now_utc().unix_timestamp_nanos() / 1_000_000) as i64,
            classification: if client.is_none() {
                "local_error"
            } else {
                result.classification
            },
            source_ip: result.source_ip,
        }],
    }
}
