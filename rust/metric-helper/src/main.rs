//! TwinEther M8 Helper. Runs once, exits. Elevated commands change the IPv4 Interface Metric
//! of non-selected interfaces so the chosen one wins for NEW connections; `restore` undoes it.
//!
//!   metric-helper status                (no Admin, read-only, JSON on stdout)
//!   metric-helper set-primary <guid>    (Administrator; GUID in Discovery's id form)
//!   metric-helper restore               (Administrator)
//!
//! Elevated commands also write `<ProgramData>\TwinEther\last-result.json` because an
//! elevated child launched through UAC cannot be piped back to the app.
mod auto_native;
mod auto_plan;
mod auto_session;
mod plan;
mod portal_control;
mod portal_network;
mod state;
mod win;

#[allow(dead_code)]
#[path = "../../network-agent/src/discovery.rs"]
mod discovery;

use plan::Iface;
use serde_json::{Value, json};
use state::{Row, State, canon_guid};
use std::{
    io,
    net::Ipv4Addr,
    path::{Path, PathBuf},
    process::ExitCode,
    thread,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

const PROBE: Ipv4Addr = Ipv4Addr::new(1, 1, 1, 1);

const OK: u8 = 0;
const BAD_ARGS: u8 = 2;
const NOT_ELEVATED: u8 = 3;
const UNTRUSTED_DIR: u8 = 4;
const PENDING: u8 = 5;
const NOT_ELIGIBLE: u8 = 6;
const TOO_LARGE: u8 = 7;
const APPLY_FAILED: u8 = 8;
const VERIFY_FAILED: u8 = 9;
const RESTORE_PARTIAL: u8 = 10;
const OTHER_WINS: u8 = 11;
const STATE_WRITE: u8 = 12;
const STATE_INVALID: u8 = 13;
const INTERNAL: u8 = 14;

#[cfg(feature = "crash-test")]
static CRASH_AT: std::sync::OnceLock<String> = std::sync::OnceLock::new();

/// Test-only abrupt exit. Compiled out of the shipped build.
#[cfg(feature = "crash-test")]
fn crash_point(stage: &str) {
    if CRASH_AT.get().is_some_and(|s| s == stage) {
        std::process::exit(99);
    }
}
#[cfg(not(feature = "crash-test"))]
fn crash_point(_stage: &str) {}

struct Outcome {
    code: u8,
    name: &'static str,
    message: String,
    extra: Value,
}

fn out(code: u8, name: &'static str, message: impl Into<String>, extra: Value) -> Outcome {
    Outcome {
        code,
        name,
        message: message.into(),
        extra,
    }
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_secs())
}

fn discovered() -> io::Result<Vec<(String, bool, bool)>> {
    Ok(discovery::list_interfaces()?
        .into_iter()
        .filter_map(|i| Some((canon_guid(&i.id)?, i.is_physical, i.status == "connected")))
        .collect())
}

fn live() -> io::Result<Vec<win::Live>> {
    win::read_live(&discovered()?)
}

fn winner_index() -> io::Result<u32> {
    win::best_index(PROBE)
}

/// Polls briefly: the route table updates right after Set but not necessarily instantly.
fn wait_winner(index: u32) -> bool {
    for _ in 0..8 {
        if winner_index().is_ok_and(|w| w == index) {
            return true;
        }
        thread::sleep(Duration::from_millis(200));
    }
    false
}

/// Restores every row. The state file is deleted only if every row verified.
fn rollback(state_path: &Path, rows: &[Row]) -> Vec<Value> {
    let mut report = Vec::new();
    let mut all_ok = true;
    let current = live().unwrap_or_default();
    for row in rows {
        let result = match current.iter().find(|l| l.iface.guid == row.guid) {
            None => Err("interface not present".to_string()),
            Some(l) => win::apply(l.luid, row.automatic, row.metric)
                .and_then(|_| win::read_one(l.luid))
                .map_err(|e| e.to_string())
                .and_then(|(metric, automatic)| {
                    if automatic == row.automatic && (row.automatic || metric == row.metric) {
                        Ok(())
                    } else {
                        Err("value did not take effect".to_string())
                    }
                }),
        };
        all_ok &= result.is_ok();
        report.push(json!({"guid": row.guid, "restored": result.is_ok(),
            "error": result.err()}));
    }
    if all_ok {
        let _ = std::fs::remove_file(state_path);
    }
    report
}

fn set_primary(arg: &str) -> (Option<PathBuf>, Outcome) {
    let Some(guid) = canon_guid(arg) else {
        return (
            None,
            out(
                BAD_ARGS,
                "BAD_GUID",
                "interface id is not a GUID",
                json!({}),
            ),
        );
    };
    if !win::is_elevated() {
        return (
            None,
            out(
                NOT_ELEVATED,
                "NOT_ELEVATED",
                "run as Administrator",
                json!({}),
            ),
        );
    }
    let dir = match win::trusted_dir() {
        Ok(d) => d,
        Err(e) => {
            return (
                None,
                out(UNTRUSTED_DIR, "UNTRUSTED_DIR", e.to_string(), json!({})),
            );
        }
    };
    let state_path = dir.join("state.json");
    let outcome = (|| {
        if state_path.exists() {
            return out(
                PENDING,
                "PENDING_STATE",
                "an earlier change is still active; restore it first",
                json!({}),
            );
        }
        let live = match live() {
            Ok(l) => l,
            Err(e) => return out(INTERNAL, "READ_FAILED", e.to_string(), json!({})),
        };
        let ifaces: Vec<Iface> = live.iter().map(|l| l.iface.clone()).collect();
        let changes = match plan::plan(&ifaces, &guid) {
            Ok(c) => c,
            Err(plan::PlanError::NotEligible) => {
                return out(
                    NOT_ELIGIBLE,
                    "NOT_ELIGIBLE",
                    "interface must be physical, connected and have an IPv4 default route",
                    json!({}),
                );
            }
            Err(plan::PlanError::TooLarge { guid, needed }) => {
                return out(
                    TOO_LARGE,
                    "METRIC_TOO_LARGE",
                    format!("{guid} would need metric {needed}; nothing was changed"),
                    json!({}),
                );
            }
        };
        let Some(selected) = live.iter().find(|l| l.iface.guid == guid) else {
            return out(
                NOT_ELIGIBLE,
                "NOT_ELIGIBLE",
                "interface not found",
                json!({}),
            );
        };
        if changes.is_empty() {
            return if wait_winner(selected.index) {
                out(
                    OK,
                    "ALREADY_PRIMARY",
                    "nothing to change",
                    json!({"changed": []}),
                )
            } else {
                out(
                    OTHER_WINS,
                    "OTHER_INTERFACE_WINS",
                    "selected interface is ahead in the table but another interface still wins; nothing was changed",
                    json!({}),
                )
            };
        }
        let rows: Vec<Row> = changes
            .iter()
            .map(|c| Row {
                guid: c.guid.clone(),
                metric: c.from_metric,
                automatic: c.from_automatic,
            })
            .collect();
        let snapshot = State {
            target: guid.clone(),
            created: now(),
            rows: rows.clone(),
        };
        if let Err(e) = state::save_new(&state_path, &snapshot) {
            return out(STATE_WRITE, "STATE_WRITE_FAILED", e.to_string(), json!({}));
        }
        crash_point("state");
        for change in &changes {
            let Some(l) = live.iter().find(|l| l.iface.guid == change.guid) else {
                continue;
            };
            if let Err(e) = win::apply(l.luid, false, change.to_metric) {
                let report = rollback(&state_path, &rows);
                return out(
                    APPLY_FAILED,
                    "APPLY_FAILED",
                    format!("{}: {e}; rolled back", change.guid),
                    json!({"rollback": report}),
                );
            }
        }
        crash_point("set");
        let readback_ok = changes.iter().all(|c| {
            live.iter()
                .find(|l| l.iface.guid == c.guid)
                .and_then(|l| win::read_one(l.luid).ok())
                .is_some_and(|(m, a)| m == c.to_metric && !a)
        });
        if !readback_ok || !wait_winner(selected.index) {
            let report = rollback(&state_path, &rows);
            return out(
                VERIFY_FAILED,
                "VERIFY_FAILED",
                "selected interface did not become the winner; rolled back",
                json!({"rollback": report}),
            );
        }
        out(
            OK,
            "SWITCHED",
            "selected interface is now the primary route for new connections",
            json!({"changed": changes.iter().map(|c| json!({
                "guid": c.guid,
                "from": {"metric": c.from_metric, "automatic": c.from_automatic},
                "to": c.to_metric})).collect::<Vec<_>>()}),
        )
    })();
    (Some(dir), outcome)
}

fn restore() -> (Option<PathBuf>, Outcome) {
    if !win::is_elevated() {
        return (
            None,
            out(
                NOT_ELEVATED,
                "NOT_ELEVATED",
                "run as Administrator",
                json!({}),
            ),
        );
    }
    let dir = match win::trusted_dir() {
        Ok(d) => d,
        Err(e) => {
            return (
                None,
                out(UNTRUSTED_DIR, "UNTRUSTED_DIR", e.to_string(), json!({})),
            );
        }
    };
    let state_path = dir.join("state.json");
    let outcome = match std::fs::read_to_string(&state_path) {
        Err(e) if e.kind() == io::ErrorKind::NotFound => {
            out(OK, "NOTHING_TO_RESTORE", "no saved state", json!({}))
        }
        Err(e) => out(STATE_INVALID, "STATE_UNREADABLE", e.to_string(), json!({})),
        // A corrupt or incomplete state is refused; no interface is touched.
        Ok(text) => match state::parse(&text) {
            Err(e) => out(STATE_INVALID, "STATE_INVALID", e.to_string(), json!({})),
            Ok(saved) => {
                let report = rollback(&state_path, &saved.rows);
                if state_path.exists() {
                    out(
                        RESTORE_PARTIAL,
                        "RESTORE_PARTIAL",
                        "some interfaces were not restored; the state was kept",
                        json!({"rollback": report}),
                    )
                } else {
                    out(
                        OK,
                        "RESTORED",
                        "original metrics restored",
                        json!({"rollback": report}),
                    )
                }
            }
        },
    };
    (Some(dir), outcome)
}

/// Read-only; needs no Administrator and never creates anything.
fn status() -> Outcome {
    let result = (|| -> io::Result<Value> {
        let live = live()?;
        let winner = winner_index().ok();
        let state_path = win::program_data()?.join("TwinEther").join("state.json");
        let pending = match std::fs::read_to_string(&state_path) {
            Err(e) if e.kind() == io::ErrorKind::NotFound => json!({"present": false}),
            Err(e) => json!({"present": true, "valid": false, "error": e.to_string()}),
            Ok(text)
                if serde_json::from_str::<Value>(&text)
                    .ok()
                    .is_some_and(|v| v["version"] == 2) =>
            {
                json!({"present":false})
            }
            Ok(text) => match state::parse(&text) {
                Err(e) => json!({"present": true, "valid": false, "error": e.to_string()}),
                Ok(s) => {
                    let differs = s.rows.iter().any(|r| {
                        live.iter()
                            .find(|l| l.iface.guid == r.guid)
                            .is_none_or(|l| {
                                l.iface.automatic != r.automatic
                                    || (!r.automatic && l.iface.metric != r.metric)
                            })
                    });
                    json!({"present": true, "valid": true, "target": s.target,
                        "created": s.created, "differsFromCurrent": differs,
                        "rows": s.rows.iter().map(|r| json!({"guid": r.guid,
                            "metric": r.metric, "automatic": r.automatic})).collect::<Vec<_>>()})
                }
            },
        };
        // Written only by elevated runs into the admin-owned directory; null if absent/invalid.
        let last_result = state_path
            .parent()
            .map(|dir| dir.join("last-result.json"))
            .and_then(|p| std::fs::read_to_string(p).ok())
            .and_then(|t| serde_json::from_str::<Value>(&t).ok());
        Ok(json!({
            "autoPending": auto_session::pending(),
            "lastResult": last_result,
            "pending": pending,
            "winnerGuid": live.iter().find(|l| Some(l.index) == winner).map(|l| l.iface.guid.clone()),
            "interfaces": live.iter().filter(|l| plan::eligible(&l.iface)).map(|l| json!({
                "guid": l.iface.guid, "index": l.index, "metric": l.iface.metric,
                "automatic": l.iface.automatic, "routeMetric": l.iface.route_metric,
                "effective": plan::effective(&l.iface)})).collect::<Vec<_>>(),
        }))
    })();
    match result {
        Ok(v) => out(OK, "STATUS", "ok", v),
        Err(e) => out(INTERNAL, "STATUS_FAILED", e.to_string(), json!({})),
    }
}

fn finish(dir: Option<PathBuf>, command: &str, o: Outcome) -> ExitCode {
    let mut doc = json!({
        "command": command, "ok": o.code == OK, "code": o.name,
        "exitCode": o.code, "message": o.message, "time": now(),
    });
    if let (Some(base), Some(extra)) = (doc.as_object_mut(), o.extra.as_object()) {
        for (k, v) in extra {
            base.insert(k.clone(), v.clone());
        }
    }
    let text = doc.to_string();
    println!("{text}");
    if let Some(dir) = dir {
        let _ = state::write_atomic(&dir.join("last-result.json"), &text);
    }
    ExitCode::from(o.code)
}

fn main() -> ExitCode {
    #[allow(unused_mut)]
    let mut args: Vec<String> = std::env::args().skip(1).collect();
    #[cfg(feature = "crash-test")]
    if let Some(at) = args.iter().position(|a| a == "--crash-at") {
        if at + 1 < args.len() {
            let _ = CRASH_AT.set(args[at + 1].clone());
            args.drain(at..=at + 1);
        }
    }
    let args: Vec<&str> = args.iter().map(String::as_str).collect();
    // Every elevated writer, including legacy M8, shares the same machine-wide lock.
    let _route_lock =
        if matches!(args.first(), Some(&"set-primary") | Some(&"restore")) && win::is_elevated() {
            match auto_native::RouteLock::acquire() {
                Ok(lock) => Some(lock),
                Err(e) => {
                    return finish(
                        None,
                        "locked",
                        out(PENDING, "AUTO_SESSION_ACTIVE", e.to_string(), json!({})),
                    );
                }
            }
        } else {
            None
        };
    match args.as_slice() {
        [
            command @ ("portal-configure"
            | "portal-delete"
            | "portal-hosts-inspect"
            | "portal-hosts-start"
            | "portal-hosts-confirm"
            | "portal-hosts-rollback"
            | "portal-enable"
            | "portal-disable"
            | "portal-watch"
            | "portal-status"
            | "portal-uninstall"
            | "portal-uninstall-purge"
            | "portal-check-install"),
            rest @ ..,
        ] => portal_control::run(command, rest),
        ["portal-network", guid, dns] => match portal_network::inspect(guid, dns) {
            Ok(observation) => finish(None, "portal-network", out(OK, "OBSERVED", "", observation)),
            Err(e) => finish(
                None,
                "portal-network",
                out(INTERNAL, "NETWORK_UNAVAILABLE", e.to_string(), json!({})),
            ),
        },
        ["auto-bridge", session, preferred, backup] => {
            match auto_session::bridge(session, preferred, backup) {
                Ok(()) => ExitCode::SUCCESS,
                Err(e) => {
                    println!("{}", json!({"event":"error","error":e.to_string()}));
                    ExitCode::from(INTERNAL)
                }
            }
        }
        ["auto-server", owner, session, preferred, backup] => {
            match owner
                .parse::<u32>()
                .map_err(io::Error::other)
                .and_then(|pid| auto_session::serve(pid, session, preferred, backup))
            {
                Ok(()) => ExitCode::SUCCESS,
                Err(e) => finish(
                    None,
                    "auto-server",
                    out(INTERNAL, "AUTO_FAILED", e.to_string(), json!({})),
                ),
            }
        }
        ["auto-restore"] => match auto_session::recover() {
            Ok(()) => finish(
                None,
                "auto-restore",
                out(OK, "RESTORED", "original metrics restored", json!({})),
            ),
            Err(e) => finish(
                None,
                "auto-restore",
                out(RESTORE_PARTIAL, "RESTORE_PARTIAL", e.to_string(), json!({})),
            ),
        },
        ["status"] => finish(None, "status", status()),
        ["set-primary", guid] => {
            let (dir, o) = set_primary(guid);
            finish(dir, "set-primary", o)
        }
        ["restore"] => {
            let (dir, o) = restore();
            finish(dir, "restore", o)
        }
        _ => finish(
            None,
            "help",
            out(
                BAD_ARGS,
                "USAGE",
                "usage: metric-helper status | set-primary <guid> | restore",
                json!({}),
            ),
        ),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn status_is_read_only_and_needs_no_admin() {
        let o = status();
        assert_eq!(o.code, OK, "{}", o.message);
        assert!(o.extra["interfaces"].is_array());
    }

    #[test]
    fn unknown_commands_and_bad_guids_are_rejected_before_any_privileged_work() {
        assert_eq!(set_primary("not-a-guid").1.code, BAD_ARGS);
        assert_eq!(set_primary("..\\..\\x").1.code, BAD_ARGS);
        // A valid GUID still cannot run without elevation.
        if !win::is_elevated() {
            assert_eq!(
                set_primary("0664f5de-4572-4b23-81fa-76ad68c37634").1.code,
                NOT_ELEVATED
            );
            assert_eq!(restore().1.code, NOT_ELEVATED);
        }
    }

    #[test]
    fn new_data_directory_is_created_protected_and_owned_by_admins_or_rejected() {
        // Runs against a throw-away base; trusted_dir_under checks ownership itself.
        let base = std::env::temp_dir().join(format!("metric-helper-dir-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        std::fs::create_dir_all(&base).unwrap();
        let result = win::trusted_dir_under(&base);
        if win::is_elevated() {
            assert!(result.is_ok(), "{result:?}");
        } else {
            // A normal user owns what it creates, so it must be refused as untrusted.
            assert!(
                result.is_err(),
                "non-admin-owned directory must not be trusted"
            );
        }
        let _ = std::fs::remove_dir_all(&base);
    }

    #[test]
    fn junction_or_symlink_data_directory_is_refused() {
        let base = std::env::temp_dir().join(format!("metric-helper-junc-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        std::fs::create_dir_all(base.join("real")).unwrap();
        let link = base.join("TwinEther");
        // mklink /J needs no privilege; skip silently if the shell is unavailable.
        let made = std::process::Command::new("cmd")
            .args(["/C", "mklink", "/J"])
            .arg(&link)
            .arg(base.join("real"))
            .output()
            .is_ok_and(|o| o.status.success());
        if made {
            assert!(win::trusted_dir_under(&base).is_err());
        }
        let _ = std::fs::remove_dir_all(&base);
    }
}
