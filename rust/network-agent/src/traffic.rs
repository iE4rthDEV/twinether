use crate::discovery::read_counters;
use serde::{Deserialize, Serialize};
use std::{
    collections::{HashMap, HashSet},
    io,
    time::{Duration, Instant},
};

pub const INTERVAL: Duration = Duration::from_secs(1);

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StartMonitoring {
    pub session_id: String,
    pub interface_ids: Vec<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrafficUpdate<'a> {
    session_id: &'a str,
    elapsed_ms: u64,
    samples: Vec<TrafficSample<'a>>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct TrafficSample<'a> {
    interface_id: &'a str,
    download_mbps: Option<f64>,
    upload_mbps: Option<f64>,
    state: &'static str,
}

#[derive(Clone, Copy)]
struct CounterSample {
    received: u64,
    sent: u64,
    at: Instant,
}

impl CounterSample {
    fn rates_since(self, previous: Self) -> Option<(f64, f64)> {
        let elapsed = self.at.checked_duration_since(previous.at)?.as_secs_f64();
        if elapsed == 0.0 {
            return None;
        }
        let received = self.received.checked_sub(previous.received)?;
        let sent = self.sent.checked_sub(previous.sent)?;
        Some((
            received as f64 * 8.0 / elapsed / 1_000_000.0,
            sent as f64 * 8.0 / elapsed / 1_000_000.0,
        ))
    }
}

pub struct Monitor {
    session_id: String,
    ids: Vec<String>,
    started: Instant,
    pub next: Instant,
    previous: HashMap<String, CounterSample>,
}

impl Monitor {
    pub fn session_id(&self) -> &str {
        &self.session_id
    }

    pub fn accepts_health(&self, input: &StartMonitoring) -> bool {
        self.session_id.eq_ignore_ascii_case(&input.session_id)
            && !input.interface_ids.is_empty()
            && input.interface_ids.len() <= 256
            && input
                .interface_ids
                .iter()
                .all(|id| self.ids.contains(&id.to_ascii_lowercase()))
    }

    pub fn start(input: StartMonitoring) -> Result<Self, &'static str> {
        if !is_guid(&input.session_id)
            || input.interface_ids.is_empty()
            || input.interface_ids.len() > 256
            || !input.interface_ids.iter().all(|id| is_guid(id))
        {
            return Err("Provide a session GUID and between 1 and 256 adapter GUIDs");
        }
        let mut seen = HashSet::new();
        let ids = input
            .interface_ids
            .into_iter()
            .map(|id| id.to_ascii_lowercase())
            .filter(|id| seen.insert(id.clone()))
            .collect();
        let started = Instant::now();
        Ok(Self {
            session_id: input.session_id,
            ids,
            started,
            next: started,
            previous: HashMap::new(),
        })
    }

    pub fn sample(&mut self) -> TrafficUpdate<'_> {
        let counters = read_counters();
        if let Err(error) = &counters {
            eprintln!("Could not read traffic counters: {error}");
        }
        let now = Instant::now();
        self.next = now + INTERVAL;
        self.record(&counters, now)
    }

    fn record(
        &mut self,
        counters: &io::Result<HashMap<String, (u64, u64)>>,
        now: Instant,
    ) -> TrafficUpdate<'_> {
        let samples = self
            .ids
            .iter()
            .map(|id| {
                let current = counters
                    .as_ref()
                    .ok()
                    .and_then(|available| available.get(id));
                let (state, rates) = if let Some(&(received, sent)) = current {
                    let current = CounterSample {
                        received,
                        sent,
                        at: now,
                    };
                    let rates = self
                        .previous
                        .insert(id.clone(), current)
                        .and_then(|previous| current.rates_since(previous));
                    (if rates.is_some() { "live" } else { "sampling" }, rates)
                } else {
                    self.previous.remove(id);
                    (
                        if counters.is_ok() {
                            "offline"
                        } else {
                            "unavailable"
                        },
                        None,
                    )
                };
                TrafficSample {
                    interface_id: id,
                    download_mbps: rates.map(|(download, _)| download),
                    upload_mbps: rates.map(|(_, upload)| upload),
                    state,
                }
            })
            .collect();

        TrafficUpdate {
            session_id: &self.session_id,
            elapsed_ms: now.duration_since(self.started).as_millis() as u64,
            samples,
        }
    }
}

pub(crate) fn is_guid(value: &str) -> bool {
    value.len() == 36
        && value.bytes().enumerate().all(|(index, byte)| {
            if matches!(index, 8 | 13 | 18 | 23) {
                byte == b'-'
            } else {
                byte.is_ascii_hexdigit()
            }
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn calculates_mbps_using_actual_elapsed_time_and_drops_resets() {
        let initial = CounterSample {
            received: 900,
            sent: 800,
            at: Instant::now(),
        };
        let later = CounterSample {
            received: initial.received + 3_000_000,
            sent: initial.sent + 750_000,
            at: initial.at + Duration::from_millis(1500),
        };
        assert_eq!(later.rates_since(initial), Some((16.0, 4.0)));
        assert_eq!(initial.rates_since(initial), None);
        assert_eq!(
            CounterSample {
                received: 0,
                ..later
            }
            .rates_since(initial),
            None
        );
    }

    #[test]
    fn loss_and_reconnect_of_one_interface_keeps_other_interface_sampling() {
        let ethernet = "a0000000-0000-4000-8000-000000000001";
        let wifi = "a0000000-0000-4000-8000-000000000002";
        let mut monitor = Monitor::start(StartMonitoring {
            session_id: "a0000000-0000-4000-8000-000000000003".into(),
            interface_ids: vec![ethernet.into(), wifi.into()],
        })
        .unwrap();
        let start = monitor.started;
        let take = |eth, wifi_bytes| {
            let mut rows = HashMap::from([(wifi.into(), (wifi_bytes, 0))]);
            if let Some(bytes) = eth {
                rows.insert(ethernet.into(), (bytes, 0));
            }
            Ok(rows)
        };
        let first = monitor.record(&take(Some(0), 0), start);
        assert!(
            first
                .samples
                .iter()
                .all(|sample| sample.state == "sampling")
        );
        let second = monitor.record(&take(None, 125_000), start + INTERVAL);
        assert_eq!(second.samples[0].state, "offline");
        assert_eq!(second.samples[0].download_mbps, None);
        assert_eq!(second.samples[1].download_mbps, Some(1.0));
        let third = monitor.record(&take(Some(10_000_000), 250_000), start + INTERVAL * 2);
        assert_eq!(third.samples[0].state, "sampling");
        assert_eq!(third.samples[1].download_mbps, Some(1.0));
    }
}
