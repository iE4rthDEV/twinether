//! M8 spike. Default `--list` is READ-ONLY. `--set`/`--restore` change a real
//! Interface Metric and need Administrator; run them only with explicit user approval.
use serde_json::json;
use std::{
    fs, io,
    net::Ipv4Addr,
    process::ExitCode,
    ptr,
    sync::atomic::{AtomicBool, Ordering},
};

static SKIP_PREFIX_FIX: AtomicBool = AtomicBool::new(false);
use windows::Win32::{
    Foundation::BOOLEAN,
    NetworkManagement::IpHelper::{
        GetBestRoute2, GetIpForwardTable2, GetIpInterfaceEntry, GetIpInterfaceTable,
        MIB_IPFORWARD_ROW2, MIB_IPFORWARD_TABLE2, MIB_IPINTERFACE_ROW, MIB_IPINTERFACE_TABLE,
        SetIpInterfaceEntry,
    },
    NetworkManagement::Ndis::NET_LUID_LH,
    Networking::WinSock::{AF_INET, SOCKADDR_IN, SOCKADDR_INET},
};

// windows 0.52 declares a return value here, but the Win32 API returns void.
#[link(name = "iphlpapi")]
unsafe extern "system" {
    fn FreeMibTable(memory: *const core::ffi::c_void);
    fn ConvertInterfaceLuidToGuid(luid: *const NET_LUID_LH, guid: *mut windows::core::GUID) -> u32;
}

const HELP: &str = "TwinEther M8 Metric Spike (Windows x64)\n\
  metric-spike --list                         read-only\n\
  metric-spike --set <GUID> <metric> <state>  Admin: save original to <state>, then set\n\
  metric-spike --set-auto <GUID> <state>      Admin: save original, switch to automatic metric\n\
  metric-spike --restore <state>              Admin: restore the saved original\n\
  metric-spike --pending <state>              read-only: is a saved state waiting / differs now\n\
  metric-spike --best <ipv4>                 read-only: GetBestRoute2 interface for an endpoint\n\
  add --no-prefix-fix anywhere to skip the SitePrefixLength=0 workaround\n";

struct Row {
    luid: NET_LUID_LH,
    index: u32,
    metric: u32,
    auto: bool,
}

fn guid_of(luid: &NET_LUID_LH) -> String {
    let mut g = windows::core::GUID::zeroed();
    let rc = unsafe { ConvertInterfaceLuidToGuid(luid, &mut g) };
    if rc != 0 {
        return String::new();
    }
    format!("{{{:?}}}", g).to_uppercase()
}

fn interfaces() -> io::Result<Vec<Row>> {
    let mut table: *mut MIB_IPINTERFACE_TABLE = ptr::null_mut();
    unsafe { GetIpInterfaceTable(AF_INET, &mut table) }.map_err(io::Error::other)?;
    // Windows owns the allocation until FreeMibTable.
    let rows = unsafe {
        let t = &*table;
        std::slice::from_raw_parts(t.Table.as_ptr(), t.NumEntries as usize)
            .iter()
            .map(|r| Row {
                luid: r.InterfaceLuid,
                index: r.InterfaceIndex,
                metric: r.Metric,
                auto: r.UseAutomaticMetric.as_bool(),
            })
            .collect()
    };
    unsafe { FreeMibTable(table.cast()) };
    Ok(rows)
}

/// (interface index, route metric) for every IPv4 default route.
fn default_routes() -> io::Result<Vec<(u32, u32)>> {
    let mut table: *mut MIB_IPFORWARD_TABLE2 = ptr::null_mut();
    unsafe { GetIpForwardTable2(AF_INET, &mut table) }.map_err(io::Error::other)?;
    let out = unsafe {
        let t = &*table;
        std::slice::from_raw_parts(t.Table.as_ptr(), t.NumEntries as usize)
            .iter()
            .filter(|r| {
                r.DestinationPrefix.PrefixLength == 0 && {
                    let a: &SOCKADDR_INET = &r.DestinationPrefix.Prefix;
                    a.si_family == AF_INET && a.Ipv4.sin_addr.S_un.S_addr == 0
                }
            })
            .map(|r| (r.InterfaceIndex, r.Metric))
            .collect()
    };
    unsafe { FreeMibTable(table.cast()) };
    Ok(out)
}

fn list() -> io::Result<()> {
    let routes = default_routes()?;
    let out: Vec<_> = interfaces()?
        .iter()
        .filter_map(|r| {
            let route = routes.iter().find(|(i, _)| *i == r.index)?;
            Some(json!({
                "guid": guid_of(&r.luid), "index": r.index,
                "interfaceMetric": r.metric, "automatic": r.auto,
                "defaultRouteMetric": route.1,
                // Windows picks the lowest route.Metric + interface.Metric.
                "effective": route.1 + r.metric,
            }))
        })
        .collect();
    println!("{}", serde_json::to_string_pretty(&out)?);
    Ok(())
}

fn entry(luid: NET_LUID_LH) -> io::Result<MIB_IPINTERFACE_ROW> {
    let mut row = MIB_IPINTERFACE_ROW::default();
    row.Family = AF_INET;
    row.InterfaceLuid = luid;
    unsafe { GetIpInterfaceEntry(&mut row) }.map_err(io::Error::other)?;
    Ok(row)
}

fn apply(luid: NET_LUID_LH, auto: bool, metric: u32) -> io::Result<()> {
    let mut row = entry(luid)?;
    row.UseAutomaticMetric = BOOLEAN(auto as u8);
    row.Metric = metric;
    // Documented IPv4 quirk: SetIpInterfaceEntry may fail unless this is zeroed.
    // `--no-prefix-fix` skips it so the spike can prove whether it is needed.
    if !SKIP_PREFIX_FIX.load(Ordering::Relaxed) {
        row.SitePrefixLength = 0;
    }
    unsafe { SetIpInterfaceEntry(&mut row) }.map_err(io::Error::other)
}

fn best(endpoint: Ipv4Addr) -> io::Result<()> {
    let mut address = SOCKADDR_IN::default();
    address.sin_family = AF_INET;
    address.sin_addr.S_un.S_addr = u32::from_ne_bytes(endpoint.octets());
    let mut route = MIB_IPFORWARD_ROW2::default();
    let mut source = SOCKADDR_INET::default();
    unsafe {
        GetBestRoute2(
            None,
            0,
            None,
            &SOCKADDR_INET { Ipv4: address },
            0,
            &mut route,
            &mut source,
        )
    }
    .map_err(io::Error::other)?;
    println!(
        "{}",
        json!({"endpoint": endpoint.to_string(), "index": route.InterfaceIndex, "routeMetric": route.Metric})
    );
    Ok(())
}

fn parse_metric(text: &str) -> io::Result<u32> {
    let metric: u32 = text.parse().map_err(io::Error::other)?;
    if !(1..=9999).contains(&metric) {
        return Err(io::Error::other("metric must be 1..9999"));
    }
    Ok(metric)
}

#[derive(Debug, PartialEq)]
struct SavedState {
    guid: String,
    metric: u32,
    automatic: bool,
}

/// Strict: every field must be present and valid, otherwise refuse.
fn parse_state(text: &str) -> io::Result<SavedState> {
    let bad = |what: &str| io::Error::other(format!("invalid state file: {what}"));
    let v: serde_json::Value = serde_json::from_str(text).map_err(|_| bad("not JSON"))?;
    let guid = v["guid"]
        .as_str()
        .filter(|g| !g.trim_matches(['{', '}']).is_empty())
        .ok_or_else(|| bad("guid"))?;
    let metric = v["metric"]
        .as_u64()
        .filter(|m| *m <= 9999)
        .ok_or_else(|| bad("metric"))? as u32;
    let automatic = v["automatic"].as_bool().ok_or_else(|| bad("automatic"))?;
    Ok(SavedState {
        guid: guid.to_string(),
        metric,
        automatic,
    })
}

/// Atomic (temp + rename). Refuses to overwrite a state that is still pending,
/// because the new snapshot would capture already-modified values as "original".
fn save_state(path: &str, row: &Row) -> io::Result<()> {
    if fs::metadata(path).is_ok() {
        return Err(io::Error::other(
            "a saved state already exists; restore it (or remove it) before changing again",
        ));
    }
    let tmp = format!("{path}.tmp");
    fs::write(
        &tmp,
        json!({"guid": guid_of(&row.luid), "metric": row.metric, "automatic": row.auto})
            .to_string(),
    )?;
    fs::rename(&tmp, path)
}

/// Test hook: `TWINETHER_CRASH_AT` makes the process exit abruptly to simulate a kill.
fn crash_point(stage: &str) {
    if std::env::var("TWINETHER_CRASH_AT").is_ok_and(|v| v == stage) {
        std::process::exit(99);
    }
}

fn find(guid: &str) -> io::Result<Row> {
    let want = guid.trim_matches(['{', '}']).to_uppercase();
    interfaces()?
        .into_iter()
        .find(|r| guid_of(&r.luid).trim_matches(['{', '}']) == want)
        .ok_or_else(|| io::Error::other("Interface GUID not found"))
}

fn run(args: &[String]) -> io::Result<()> {
    match args
        .iter()
        .map(String::as_str)
        .collect::<Vec<_>>()
        .as_slice()
    {
        ["--list"] => list(),
        ["--set", guid, metric, state] => {
            let metric = parse_metric(metric)?;
            let row = find(guid)?;
            // Persist the original BEFORE touching anything.
            save_state(state, &row)?;
            crash_point("state");
            apply(row.luid, false, metric)?;
            crash_point("set");
            Ok(())
        }
        ["--set-auto", guid, state] => {
            let row = find(guid)?;
            save_state(state, &row)?;
            apply(row.luid, true, row.metric)
        }
        ["--best", endpoint] => best(endpoint.parse().map_err(io::Error::other)?),
        ["--pending", state] => {
            // Read-only: is a saved rollback state still waiting, and does it differ from now?
            let saved = parse_state(&fs::read_to_string(state)?)?;
            let row = find(&saved.guid)?;
            let differs = row.metric != saved.metric || row.auto != saved.automatic;
            println!(
                "{}",
                json!({"pending": true, "differsFromCurrent": differs})
            );
            Ok(())
        }
        ["--restore", state] => {
            // Refuse a corrupt or incomplete state: never guess values for a real interface.
            let saved = parse_state(&fs::read_to_string(state)?)?;
            let row = find(&saved.guid)?;
            apply(row.luid, saved.automatic, saved.metric)?;
            // Verify from Windows before discarding the only copy of the original.
            let now = find(&saved.guid)?;
            if now.auto != saved.automatic || (!saved.automatic && now.metric != saved.metric) {
                return Err(io::Error::other("restore did not take effect; state kept"));
            }
            fs::remove_file(state)
        }
        _ => {
            print!("{HELP}");
            Ok(())
        }
    }
}

fn main() -> ExitCode {
    let mut args: Vec<String> = std::env::args().skip(1).collect();
    if let Some(at) = args.iter().position(|a| a == "--no-prefix-fix") {
        args.remove(at);
        SKIP_PREFIX_FIX.store(true, Ordering::Relaxed);
    }
    match run(&args) {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("error: {e}");
            ExitCode::FAILURE
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn metric_range_is_enforced() {
        assert!(parse_metric("1").is_ok());
        assert!(parse_metric("9999").is_ok());
        assert!(parse_metric("0").is_err());
        assert!(parse_metric("10000").is_err());
        assert!(parse_metric("abc").is_err());
    }

    #[test]
    fn list_and_best_route_read_without_admin() {
        assert!(!default_routes().unwrap().is_empty());
        assert!(best(Ipv4Addr::new(1, 1, 1, 1)).is_ok());
    }

    #[test]
    fn state_requires_every_field_and_valid_values() {
        let ok = r#"{"guid":"{AAAA}","metric":10,"automatic":false}"#;
        assert_eq!(
            parse_state(ok).unwrap(),
            SavedState {
                guid: "{AAAA}".into(),
                metric: 10,
                automatic: false
            }
        );
        for bad in [
            "",
            "{",
            r#"{"guid":"{AAAA}"}"#,
            r#"{"guid":"{AAAA}","metric":10}"#,
            r#"{"guid":"{AAAA}","automatic":true}"#,
            r#"{"metric":10,"automatic":true}"#,
            r#"{"guid":"{}","metric":10,"automatic":true}"#,
            r#"{"guid":"{AAAA}","metric":10000,"automatic":true}"#,
            r#"{"guid":"{AAAA}","metric":4294967306,"automatic":true}"#,
            r#"{"guid":"{AAAA}","metric":-1,"automatic":true}"#,
            r#"{"guid":"{AAAA}","metric":"10","automatic":true}"#,
        ] {
            assert!(parse_state(bad).is_err(), "should refuse: {bad}");
        }
    }

    #[test]
    fn save_state_is_atomic_and_never_overwrites_a_pending_state() {
        let path =
            std::env::temp_dir().join(format!("metric-spike-test-{}.json", std::process::id()));
        let path = path.to_str().unwrap();
        let _ = fs::remove_file(path);
        let row = interfaces().unwrap().into_iter().next().unwrap();
        save_state(path, &row).unwrap();
        assert!(!std::path::Path::new(&format!("{path}.tmp")).exists());
        let first = fs::read_to_string(path).unwrap();
        assert!(parse_state(&first).is_ok());
        assert!(save_state(path, &row).is_err());
        assert_eq!(fs::read_to_string(path).unwrap(), first);
        fs::remove_file(path).unwrap();
    }

    #[test]
    fn unknown_guid_is_rejected_before_any_change() {
        assert!(find("{00000000-0000-0000-0000-000000000000}").is_err());
    }
}
