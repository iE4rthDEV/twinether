//! Pure planning. No Win32 calls, so everything here is testable without Administrator.

pub const MARGIN: u32 = 50;
pub const METRIC_MAX: u32 = 9999;

#[derive(Clone, Debug, PartialEq)]
pub struct Iface {
    /// Canonical GUID: lowercase, no braces.
    pub guid: String,
    pub metric: u32,
    pub automatic: bool,
    /// Lowest metric among this interface's IPv4 default routes.
    pub route_metric: u32,
    pub physical: bool,
    pub connected: bool,
    pub has_default: bool,
}

#[derive(Debug, PartialEq)]
pub struct Change {
    pub guid: String,
    pub from_metric: u32,
    pub from_automatic: bool,
    pub to_metric: u32,
}

#[derive(Debug, PartialEq)]
pub enum PlanError {
    /// Selected interface is not Physical + Connected + has an IPv4 default route.
    NotEligible,
    /// Required metric does not fit 1..=9999. Refuse the whole operation.
    TooLarge { guid: String, needed: u32 },
}

pub fn eligible(i: &Iface) -> bool {
    i.physical && i.connected && i.has_default
}

pub fn effective(i: &Iface) -> u32 {
    i.route_metric.saturating_add(i.metric)
}

/// Raise (never lower) every other eligible interface so that its effective metric is at
/// least `effective(selected) + MARGIN`. The selected interface is never touched.
pub fn plan(ifaces: &[Iface], selected: &str) -> Result<Vec<Change>, PlanError> {
    let chosen = ifaces
        .iter()
        .find(|i| i.guid == selected && eligible(i))
        .ok_or(PlanError::NotEligible)?;
    let target = effective(chosen).saturating_add(MARGIN);
    let mut changes = Vec::new();
    for other in ifaces.iter().filter(|i| i.guid != selected && eligible(i)) {
        if effective(other) >= target {
            continue;
        }
        let needed = target.saturating_sub(other.route_metric);
        if needed > METRIC_MAX {
            return Err(PlanError::TooLarge {
                guid: other.guid.clone(),
                needed,
            });
        }
        changes.push(Change {
            guid: other.guid.clone(),
            from_metric: other.metric,
            from_automatic: other.automatic,
            to_metric: needed,
        });
    }
    Ok(changes)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn iface(guid: &str, metric: u32, route: u32) -> Iface {
        Iface {
            guid: guid.into(),
            metric,
            automatic: false,
            route_metric: route,
            physical: true,
            connected: true,
            has_default: true,
        }
    }

    #[test]
    fn raises_only_the_other_interface_to_margin() {
        // Wi-Fi 10+10=20 wins; choose Ethernet 50+50=100.
        let list = [iface("wifi", 10, 10), iface("eth", 50, 50)];
        let plan = plan(&list, "eth").unwrap();
        assert_eq!(plan.len(), 1);
        assert_eq!(plan[0].guid, "wifi");
        // target = 100 + 50 = 150; wifi route is 10 so interface metric must be 140.
        assert_eq!(plan[0].to_metric, 140);
        assert_eq!((plan[0].from_metric, plan[0].from_automatic), (10, false));
    }

    #[test]
    fn nothing_to_do_when_already_far_enough() {
        let list = [iface("wifi", 10, 10), iface("eth", 200, 50)];
        assert!(plan(&list, "wifi").unwrap().is_empty());
    }

    #[test]
    fn exactly_at_margin_is_enough_and_one_below_is_not() {
        let list = [iface("a", 10, 10), iface("b", 10, 10)];
        assert_eq!(plan(&list, "a").unwrap()[0].to_metric, 60);
        let at = [iface("a", 10, 10), iface("b", 60, 10)];
        assert!(plan(&at, "a").unwrap().is_empty());
        let below = [iface("a", 10, 10), iface("b", 59, 10)];
        assert_eq!(plan(&below, "a").unwrap()[0].to_metric, 60);
    }

    #[test]
    fn never_lowers_and_never_touches_the_selected_one() {
        let list = [iface("a", 500, 10), iface("b", 10, 10)];
        // Choosing "a" (eff 510) makes b need 560-10=550.
        let p = plan(&list, "a").unwrap();
        assert_eq!(p.len(), 1);
        assert_eq!(p[0].guid, "b");
        assert!(p[0].to_metric > p[0].from_metric);
    }

    #[test]
    fn automatic_interface_is_planned_with_its_flag_preserved_for_rollback() {
        let mut auto = iface("eth", 25, 50);
        auto.automatic = true;
        let list = [iface("wifi", 10, 10), auto];
        let p = plan(&list, "wifi").unwrap();
        assert!(p.is_empty(), "eth effective 75 >= 20+50 is already enough");
        let list = [iface("wifi", 10, 10), {
            let mut a = iface("eth", 25, 10);
            a.automatic = true;
            a
        }];
        let p = plan(&list, "wifi").unwrap();
        assert_eq!(p[0].to_metric, 60);
        assert!(p[0].from_automatic);
        assert_eq!(p[0].from_metric, 25);
    }

    #[test]
    fn uses_lowest_default_route_metric_per_interface() {
        // route_metric already carries the lowest default-route metric of the interface.
        let list = [iface("a", 10, 5), iface("b", 10, 40)];
        // a eff 15 -> b must reach 65 -> interface metric 65-40=25.
        assert_eq!(plan(&list, "a").unwrap()[0].to_metric, 25);
    }

    #[test]
    fn refuses_the_whole_plan_when_a_metric_would_exceed_the_cap() {
        let list = [iface("a", 9990, 10), iface("b", 10, 10), iface("c", 10, 10)];
        // choose a (eff 10000): b and c would need 10040 > 9999.
        assert!(matches!(
            plan(&list, "a"),
            Err(PlanError::TooLarge { needed, .. }) if needed > METRIC_MAX
        ));
    }

    #[test]
    fn ignores_virtual_disconnected_and_no_default_route_interfaces() {
        let mut vpn = iface("vpn", 1, 1);
        vpn.physical = false;
        let mut down = iface("down", 1, 1);
        down.connected = false;
        let mut nodef = iface("nodef", 1, 1);
        nodef.has_default = false;
        let list = [iface("a", 10, 10), iface("b", 10, 10), vpn, down, nodef];
        let p = plan(&list, "a").unwrap();
        assert_eq!(p.len(), 1);
        assert_eq!(p[0].guid, "b");
    }

    #[test]
    fn selected_must_be_physical_connected_and_have_a_default_route() {
        let mut vpn = iface("vpn", 1, 1);
        vpn.physical = false;
        let mut down = iface("down", 1, 1);
        down.connected = false;
        let mut nodef = iface("nodef", 1, 1);
        nodef.has_default = false;
        let list = [iface("a", 10, 10), vpn, down, nodef];
        for guid in ["vpn", "down", "nodef", "missing"] {
            assert_eq!(plan(&list, guid), Err(PlanError::NotEligible), "{guid}");
        }
    }

    #[test]
    fn single_eligible_interface_needs_no_change() {
        assert!(plan(&[iface("a", 10, 10)], "a").unwrap().is_empty());
    }
}
