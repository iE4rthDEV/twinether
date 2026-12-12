//! Bounded two-role planner. Always derived from immutable session baseline.
use crate::{
    plan::{Iface, MARGIN, METRIC_MAX, effective, eligible},
    state::Row,
};
pub fn plan(baseline: &[Row], live: &[Iface], target: &str) -> Result<Vec<Row>, &'static str> {
    if baseline.len() != 2
        || baseline[0].guid == baseline[1].guid
        || !baseline.iter().any(|r| r.guid == target)
    {
        return Err("INVALID_PAIR");
    }
    let chosen = live
        .iter()
        .find(|i| i.guid == target && eligible(i))
        .ok_or("NOT_ELIGIBLE")?;
    let original = baseline.iter().find(|b| b.guid == target).unwrap();
    let goal = original
        .metric
        .max(1)
        .checked_add(chosen.route_metric)
        .and_then(|n| n.checked_add(MARGIN))
        .ok_or("METRIC_TOO_LARGE")?;
    let mut rows = Vec::new();
    for b in baseline {
        let current = live
            .iter()
            .find(|i| i.guid == b.guid)
            .ok_or("INTERFACE_MISSING")?;
        // Offline non-target is still restored/controlled by GUID; no route is fabricated.
        let metric = if b.guid == target {
            b.metric.max(1)
        } else if current.has_default {
            b.metric
                .max(goal.saturating_sub(current.route_metric))
                .max(1)
        } else {
            b.metric.max(1)
        };
        if metric > METRIC_MAX {
            return Err("METRIC_TOO_LARGE");
        }
        rows.push(Row {
            guid: b.guid.clone(),
            metric,
            automatic: false,
        });
    }
    for other in live
        .iter()
        .filter(|i| i.connected && i.has_default && !baseline.iter().any(|b| b.guid == i.guid))
    {
        if effective(other) <= original.metric.max(1) + chosen.route_metric + MARGIN {
            return Err("OTHER_INTERFACE_WINS");
        }
    }
    Ok(rows)
}
pub fn owned(current: &Row, expected: &Row) -> bool {
    current.guid == expected.guid
        && current.automatic == expected.automatic
        && (expected.automatic || current.metric == expected.metric)
}
#[cfg(test)]
mod tests {
    use super::*;
    fn iface(id: &str, metric: u32, route: u32) -> Iface {
        Iface {
            guid: id.into(),
            metric,
            automatic: false,
            route_metric: route,
            physical: true,
            connected: true,
            has_default: true,
        }
    }
    #[test]
    fn repeated_switches_never_accumulate_metrics() {
        let baseline = vec![
            Row {
                guid: "wifi".into(),
                metric: 10,
                automatic: true,
            },
            Row {
                guid: "eth".into(),
                metric: 50,
                automatic: false,
            },
        ];
        let mut live = vec![iface("wifi", 10, 10), iface("eth", 50, 50)];
        for n in 0..100 {
            let target = if n % 2 == 0 { "eth" } else { "wifi" };
            let rows = plan(&baseline, &live, target).unwrap();
            assert_eq!(rows[0].metric, if target == "eth" { 140 } else { 10 });
            assert_eq!(rows[1].metric, 50);
            for row in rows {
                let i = live.iter_mut().find(|i| i.guid == row.guid).unwrap();
                i.metric = row.metric;
            }
        }
        assert!(baseline[0].automatic);
    }
    #[test]
    fn caps_and_unmanaged_competitors_are_refused() {
        let baseline = vec![
            Row {
                guid: "a".into(),
                metric: 9999,
                automatic: false,
            },
            Row {
                guid: "b".into(),
                metric: 1,
                automatic: false,
            },
        ];
        assert_eq!(
            plan(&baseline, &[iface("a", 9999, 0), iface("b", 1, 0)], "a"),
            Err("METRIC_TOO_LARGE")
        );
        let baseline = vec![
            Row {
                guid: "a".into(),
                metric: 10,
                automatic: false,
            },
            Row {
                guid: "b".into(),
                metric: 50,
                automatic: false,
            },
        ];
        assert_eq!(
            plan(
                &baseline,
                &[iface("a", 10, 10), iface("b", 50, 50), iface("vpn", 1, 1)],
                "a"
            ),
            Err("OTHER_INTERFACE_WINS")
        );
    }
}
