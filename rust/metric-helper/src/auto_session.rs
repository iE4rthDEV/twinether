//! Elevated Auto session + unprivileged stdio bridge. Never accepts arbitrary paths/metrics.
use crate::{
    auto_native as native, auto_plan,
    state::{Row, canon_guid},
    win,
};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{
    io::{self, BufRead, BufReader, Read, Write},
    path::Path,
    sync::mpsc,
    thread,
    time::{Duration, Instant},
};
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Transaction {
    before: Vec<Row>,
    intended: Vec<Row>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Ledger {
    version: u32,
    session: String,
    preferred: String,
    backup: String,
    baseline: Vec<Row>,
    applied: Vec<Row>,
    transaction: Option<Transaction>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Request {
    id: u64,
    session: String,
    sequence: u64,
    command: String,
    target: Option<String>,
}
fn parse_ledger(text: &str) -> io::Result<Ledger> {
    if text.len() > 16384 {
        return Err(io::Error::other("STATE_INVALID"));
    }
    let l: Ledger = serde_json::from_str(text).map_err(io::Error::other)?;
    let valid_rows = |rows: &[Row]| {
        rows.len() == 2
            && rows
                .iter()
                .all(|r| canon_guid(&r.guid).as_ref() == Some(&r.guid) && r.metric <= 9999)
            && rows.iter().any(|r| r.guid == l.preferred)
            && rows.iter().any(|r| r.guid == l.backup)
    };
    if l.version != 2
        || canon_guid(&l.session).is_none()
        || l.preferred == l.backup
        || !valid_rows(&l.baseline)
        || !valid_rows(&l.applied)
        || l.transaction
            .as_ref()
            .is_some_and(|t| !valid_rows(&t.before) || !valid_rows(&t.intended))
    {
        return Err(io::Error::other("STATE_INVALID"));
    }
    Ok(l)
}
fn persist(path: &Path, l: &Ledger) -> io::Result<()> {
    let tmp = path.with_extension("tmp");
    let mut file = std::fs::OpenOptions::new()
        .create(true)
        .truncate(true)
        .write(true)
        .open(&tmp)?;
    file.write_all(
        serde_json::to_string(l)
            .map_err(io::Error::other)?
            .as_bytes(),
    )?;
    file.sync_all()?;
    drop(file);
    std::fs::rename(tmp, path)
}
trait Network {
    fn read(&self) -> io::Result<Vec<crate::plan::Iface>>;
    fn apply(&mut self, guid: &str, automatic: bool, metric: u32) -> io::Result<()>;
}
struct WindowsNetwork;
impl Network for WindowsNetwork {
    fn read(&self) -> io::Result<Vec<crate::plan::Iface>> {
        Ok(crate::live()?.into_iter().map(|l| l.iface).collect())
    }
    fn apply(&mut self, guid: &str, automatic: bool, metric: u32) -> io::Result<()> {
        let live = crate::live()?;
        let l = live
            .iter()
            .find(|l| l.iface.guid == guid)
            .ok_or_else(|| io::Error::other("INTERFACE_MISSING"))?;
        win::apply(l.luid, automatic, metric)
    }
}
fn rows(live: &[crate::plan::Iface], pair: &[Row]) -> io::Result<Vec<Row>> {
    pair.iter()
        .map(|b| {
            live.iter()
                .find(|l| l.guid == b.guid)
                .map(|l| Row {
                    guid: b.guid.clone(),
                    metric: l.metric,
                    automatic: l.automatic,
                })
                .ok_or_else(|| io::Error::other("INTERFACE_MISSING"))
        })
        .collect()
}
fn write_rows(
    network: &mut impl Network,
    path: &Path,
    ledger: &mut Ledger,
    desired: Vec<Row>,
) -> io::Result<()> {
    let live = network.read()?;
    let before = rows(&live, &ledger.baseline)?;
    if before
        .iter()
        .any(|r| !ledger.applied.iter().any(|a| auto_plan::owned(r, a)))
    {
        return Err(io::Error::other("EXTERNAL_CHANGE"));
    }
    ledger.transaction = Some(Transaction {
        before: before.clone(),
        intended: desired.clone(),
    });
    persist(path, ledger)?;
    crate::crash_point("auto-state");
    for (index, row) in desired.iter().enumerate() {
        let current = network.read()?;
        let l = current
            .iter()
            .find(|l| l.guid == row.guid)
            .ok_or_else(|| io::Error::other("INTERFACE_MISSING"))?;
        let observed = Row {
            guid: row.guid.clone(),
            metric: l.metric,
            automatic: l.automatic,
        };
        if !auto_plan::owned(&observed, &before[index]) {
            return Err(io::Error::other("EXTERNAL_CHANGE"));
        }
        if !auto_plan::owned(&observed, row) {
            network.apply(&row.guid, row.automatic, row.metric)?;
        }
        crate::crash_point("auto-partial");
    }
    let current = rows(&network.read()?, &ledger.baseline)?;
    if !current
        .iter()
        .all(|r| desired.iter().any(|a| auto_plan::owned(r, a)))
    {
        return Err(io::Error::other("VERIFY_FAILED"));
    }
    ledger.applied = current;
    persist(path, ledger)
}
/// Restore only rows that are still owned. A row already restored is accepted on a later retry.
fn restore_to(
    network: &mut impl Network,
    path: &Path,
    ledger: &mut Ledger,
    desired: Vec<Row>,
    finish: bool,
) -> io::Result<()> {
    let mut conflict = false;
    for row in &desired {
        let current = network.read()?;
        let Some(l) = current.iter().find(|l| l.guid == row.guid) else {
            conflict = true;
            continue;
        };
        let observed = Row {
            guid: row.guid.clone(),
            metric: l.metric,
            automatic: l.automatic,
        };
        if auto_plan::owned(&observed, row) {
            continue;
        }
        let owned = ledger
            .applied
            .iter()
            .chain(
                ledger
                    .transaction
                    .iter()
                    .flat_map(|t| t.before.iter().chain(&t.intended)),
            )
            .any(|a| auto_plan::owned(&observed, a));
        if !owned
            || network.apply(&row.guid, row.automatic, row.metric).is_err()
            || !network.read().is_ok_and(|live| {
                live.iter().any(|i| {
                    i.guid == row.guid
                        && i.automatic == row.automatic
                        && (row.automatic || i.metric == row.metric)
                })
            })
        {
            conflict = true;
        }
    }
    if conflict {
        return Err(io::Error::other("RECOVERY_CONFLICT"));
    }
    if finish {
        std::fs::remove_file(path)?;
    } else {
        ledger.applied = rows(&network.read()?, &ledger.baseline)?;
        ledger.transaction = None;
        persist(path, ledger)?;
    }
    Ok(())
}
pub fn pending() -> Value {
    let result =
        win::program_data().and_then(|d| std::fs::read_to_string(d.join("TwinEther/state.json")));
    match result {
        Err(e) if e.kind() == io::ErrorKind::NotFound => json!({"present":false}),
        Err(_) => json!({"present":true,"valid":false}),
        Ok(text)
            if serde_json::from_str::<Value>(&text)
                .ok()
                .is_some_and(|v| v["version"] == 1) =>
        {
            json!({"present":false})
        }
        Ok(text) => match parse_ledger(&text) {
            Ok(_) => json!({"present":true,"valid":true}),
            Err(_) => json!({"present":true,"valid":false}),
        },
    }
}
pub fn recover() -> io::Result<()> {
    if !win::is_elevated() {
        return Err(io::Error::other("NOT_ELEVATED"));
    }
    let _lock = native::RouteLock::acquire()?;
    let dir = win::trusted_dir()?;
    native::audit_path(&dir)?;
    let path = dir.join("state.json");
    native::audit_path(&path)?;
    let mut ledger = parse_ledger(&std::fs::read_to_string(&path)?)?;
    let baseline = ledger.baseline.clone();
    restore_to(&mut WindowsNetwork, &path, &mut ledger, baseline, true)
}
fn reader(input: impl Read + Send + 'static) -> mpsc::Receiver<String> {
    let (tx, rx) = mpsc::sync_channel(16);
    thread::spawn(move || {
        let mut input = BufReader::new(input);
        loop {
            let mut bytes = Vec::new();
            if (&mut input)
                .take(16385)
                .read_until(b'\n', &mut bytes)
                .is_err()
                || bytes.is_empty()
                || bytes.len() > 16384
                || bytes.last() != Some(&b'\n')
            {
                break;
            }
            let Ok(text) = String::from_utf8(bytes) else {
                break;
            };
            if tx.try_send(text).is_err() {
                break;
            }
        }
    });
    rx
}
fn send(output: &mut impl Write, value: Value) -> io::Result<()> {
    writeln!(output, "{value}")?;
    output.flush()
}
type Reply = (Value, mpsc::SyncSender<io::Result<()>>);
fn writer(mut pipe: std::fs::File) -> mpsc::SyncSender<Reply> {
    let (tx, rx) = mpsc::sync_channel::<Reply>(1);
    thread::spawn(move || {
        while let Ok((value, done)) = rx.recv() {
            let result = send(&mut pipe, value);
            let failed = result.is_err();
            let _ = done.send(result);
            if failed {
                break;
            }
        }
    });
    tx
}
fn reply(output: &mpsc::SyncSender<Reply>, value: Value) -> io::Result<()> {
    let (tx, rx) = mpsc::sync_channel(1);
    output
        .try_send((value, tx))
        .map_err(|_| io::Error::other("PIPE_BACKPRESSURE"))?;
    rx.recv_timeout(Duration::from_secs(1))
        .map_err(|_| io::Error::other("PIPE_WRITE_TIMEOUT"))?
}
pub fn bridge(session: &str, preferred: &str, backup: &str) -> io::Result<()> {
    native::protected_install()?;
    if canon_guid(session).as_deref() != Some(session)
        || canon_guid(preferred).as_deref() != Some(preferred)
        || canon_guid(backup).as_deref() != Some(backup)
        || preferred == backup
    {
        return Err(io::Error::other("INVALID_PAIR"));
    }
    let input = reader(io::stdin());
    let started = Instant::now();
    let server = native::elevate(&format!(
        "auto-server {} {session} {preferred} {backup}",
        std::process::id()
    ))?;
    if started.elapsed() > Duration::from_secs(120) {
        return Err(io::Error::other("UAC_TIMEOUT"));
    }
    let mut pipe = loop {
        if !server.alive() || started.elapsed() > Duration::from_secs(125) {
            return Err(io::Error::other("HELPER_START_FAILED"));
        }
        match native::connect(&format!("{session}-in"), &server, 2) {
            Ok(p) => break p,
            Err(_) => thread::sleep(Duration::from_millis(50)),
        }
    };
    let reply_pipe = loop {
        if !server.alive() || started.elapsed() > Duration::from_secs(125) {
            return Err(io::Error::other("HELPER_START_FAILED"));
        }
        match native::connect(&format!("{session}-out"), &server, 1) {
            Ok(p) => break p,
            Err(_) => thread::sleep(Duration::from_millis(50)),
        }
    };
    let output = reader(reply_pipe);
    send(&mut io::stdout(), json!({"event":"connected"}))?;
    loop {
        match input.try_recv() {
            Ok(line) => {
                pipe.write_all(line.as_bytes())?;
                pipe.flush()?;
            }
            Err(mpsc::TryRecvError::Disconnected) => return Ok(()),
            _ => {}
        }
        match output.recv_timeout(Duration::from_millis(25)) {
            Ok(line) => {
                io::stdout().write_all(line.as_bytes())?;
                io::stdout().flush()?;
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => return Ok(()),
            _ => {}
        }
    }
}
pub fn serve(owner_pid: u32, session: &str, preferred: &str, backup: &str) -> io::Result<()> {
    if !win::is_elevated() {
        return Err(io::Error::other("NOT_ELEVATED"));
    }
    native::protected_install()?;
    if canon_guid(session).as_deref() != Some(session)
        || canon_guid(preferred).as_deref() != Some(preferred)
        || canon_guid(backup).as_deref() != Some(backup)
        || preferred == backup
    {
        return Err(io::Error::other("INVALID_PAIR"));
    }
    let owner = native::Process::open(owner_pid)?;
    native::validate_owner(&owner)?;
    let _lock = native::RouteLock::acquire()?;
    // Independent file objects: synchronous ReadFile must not block response writes.
    let input_pipe = native::server(&format!("{session}-in"), 1)?;
    let output_pipe = native::server(&format!("{session}-out"), 2)?;
    let (tx, rx) = mpsc::sync_channel(1);
    thread::spawn(move || {
        let result = native::accept(input_pipe, owner_pid)
            .and_then(|input| native::accept(output_pipe, owner_pid).map(|output| (input, output)));
        let _ = tx.send(result);
    });
    let (input_pipe, output_pipe) = rx
        .recv_timeout(Duration::from_secs(10))
        .map_err(io::Error::other)??;
    let input = reader(input_pipe);
    let output = writer(output_pipe);
    let mut last_heartbeat = Instant::now();
    let mut sequence = 0;
    let dir = win::trusted_dir()?;
    native::audit_path(&dir)?;
    let path = dir.join("state.json");
    if path.exists() {
        return Err(io::Error::other("PENDING_STATE"));
    }
    let mut ledger: Option<Ledger> = None;
    let mut cleanup = true;
    let mut faulted = false;
    let mut active_target: Option<String> = None;
    let result = (|| -> io::Result<()> {
        loop {
            if !owner.alive() || last_heartbeat.elapsed() > Duration::from_secs(15) {
                return Err(io::Error::other("OWNER_LOST"));
            }
            let line = match input.recv_timeout(Duration::from_millis(250)) {
                Ok(line) => line,
                Err(mpsc::RecvTimeoutError::Timeout) => continue,
                Err(_) => return Err(io::Error::other("OWNER_LOST")),
            };
            let request: Request = serde_json::from_str(&line).map_err(io::Error::other)?;
            if request.session != session
                || request.sequence <= sequence
                || request.id != request.sequence
            {
                return Err(io::Error::other("INVALID_SEQUENCE"));
            }
            sequence = request.sequence;
            let response = (|| -> io::Result<Value> {
                match request.command.as_str() {
                    "heartbeat" => {
                        last_heartbeat = Instant::now();
                        Ok(json!({}))
                    }
                    "commit" if ledger.is_none() && request.target.is_none() => {
                        let live = crate::live()?;
                        let pair: Vec<Row> = [preferred, backup]
                            .iter()
                            .map(|id| {
                                let l = live
                                    .iter()
                                    .find(|l| {
                                        l.iface.guid == *id && crate::plan::eligible(&l.iface)
                                    })
                                    .ok_or_else(|| io::Error::other("NOT_ELIGIBLE"))?;
                                Ok(Row {
                                    guid: l.iface.guid.clone(),
                                    metric: l.iface.metric,
                                    automatic: l.iface.automatic,
                                })
                            })
                            .collect::<io::Result<_>>()?;
                        let ifaces: Vec<_> = live.iter().map(|l| l.iface.clone()).collect();
                        auto_plan::plan(&pair, &ifaces, preferred).map_err(io::Error::other)?;
                        auto_plan::plan(&pair, &ifaces, backup).map_err(io::Error::other)?;
                        let l = Ledger {
                            version: 2,
                            session: session.into(),
                            preferred: preferred.into(),
                            backup: backup.into(),
                            baseline: pair.clone(),
                            applied: pair,
                            transaction: None,
                        };
                        persist(&path, &l)?;
                        ledger = Some(l);
                        last_heartbeat = Instant::now();
                        Ok(json!({}))
                    }
                    "activate" => {
                        if faulted {
                            return Err(io::Error::other("SESSION_PAUSED"));
                        }
                        let l = ledger
                            .as_mut()
                            .ok_or_else(|| io::Error::other("NOT_COMMITTED"))?;
                        if l.transaction.is_some() {
                            return Err(io::Error::other("TRANSACTION_PENDING"));
                        }
                        let target = match request.target.as_deref() {
                            Some("preferred") => preferred,
                            Some("backup") => backup,
                            _ => return Err(io::Error::other("INVALID_TARGET")),
                        };
                        let before = crate::winner_index().ok();
                        let live = crate::live()?;
                        let ifaces: Vec<_> = live.iter().map(|l| l.iface.clone()).collect();
                        let desired = auto_plan::plan(&l.baseline, &ifaces, target)
                            .map_err(io::Error::other)?;
                        write_rows(&mut WindowsNetwork, &path, l, desired)?;
                        active_target = Some(target.to_string());
                        let index = live.iter().find(|i| i.iface.guid == target).unwrap().index;
                        if !crate::wait_winner(index) {
                            return Err(io::Error::other("VERIFY_FAILED"));
                        }
                        Ok(json!({"winnerId":target,"changed":before != Some(index)}))
                    }
                    "rollback" => {
                        faulted = true;
                        let l = ledger
                            .as_mut()
                            .ok_or_else(|| io::Error::other("NOT_COMMITTED"))?;
                        let before = l
                            .transaction
                            .as_ref()
                            .map(|t| t.before.clone())
                            .ok_or_else(|| io::Error::other("NO_TRANSACTION"))?;
                        restore_to(&mut WindowsNetwork, &path, l, before, false)?;
                        Ok(json!({}))
                    }
                    "confirm" => {
                        let l = ledger
                            .as_mut()
                            .ok_or_else(|| io::Error::other("NOT_COMMITTED"))?;
                        if faulted {
                            return Err(io::Error::other("SESSION_PAUSED"));
                        }
                        let live = crate::live()?;
                        if !rows(&WindowsNetwork.read()?, &l.baseline)?
                            .iter()
                            .all(|r| l.applied.iter().any(|a| auto_plan::owned(r, a)))
                            || !live.iter().any(|i| {
                                Some(&i.iface.guid) == active_target.as_ref()
                                    && crate::winner_index().ok() == Some(i.index)
                            })
                        {
                            return Err(io::Error::other("VERIFY_FAILED"));
                        }
                        l.transaction = None;
                        persist(&path, l)?;
                        Ok(json!({}))
                    }
                    "stop-and-restore" if request.target.is_none() => {
                        if let Some(l) = &mut ledger {
                            let baseline = l.baseline.clone();
                            restore_to(&mut WindowsNetwork, &path, l, baseline, true)?;
                        }
                        cleanup = false;
                        Ok(json!({"stopped":true}))
                    }
                    _ => Err(io::Error::other("UNKNOWN_COMMAND")),
                }
            })();
            let stop = response.as_ref().is_ok_and(|v| v["stopped"] == true);
            let failed_mutation = response.is_err() && request.command == "activate";
            let value = match response {
                Ok(data) => json!({"id":request.id,"ok":true,"data":data}),
                Err(e) => json!({"id":request.id,"ok":false,"error":e.to_string()}),
            };
            reply(&output, value)?;
            if failed_mutation {
                // Preserve before-image for one rollback. Pause is enforced by main; no new activate accepted below.
                if let Some(l) = &mut ledger {
                    if let Some(t) = &l.transaction {
                        let before = t.before.clone();
                        let _ = restore_to(&mut WindowsNetwork, &path, l, before, false);
                    }
                }
                faulted = true;
            }
            if stop {
                return Ok(());
            }
        }
    })();
    if cleanup {
        if let Some(l) = &mut ledger {
            let baseline = l.baseline.clone();
            restore_to(&mut WindowsNetwork, &path, l, baseline, true)?;
        }
    }
    result
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn server_can_reply_while_its_reader_waits_and_writes_have_a_deadline() {
        let session = format!("duplex-{}", std::process::id());
        let input = native::server(&format!("{session}-in"), 1).unwrap();
        let output = native::server(&format!("{session}-out"), 2).unwrap();
        let (tx, rx) = mpsc::channel();
        thread::spawn(move || {
            let input = native::accept(input, std::process::id()).unwrap();
            let output = native::accept(output, std::process::id()).unwrap();
            let _reader = reader(input);
            let writer = writer(output);
            let result = reply(&writer, json!({"hello":true}));
            tx.send(result).unwrap();
        });
        let owner = native::Process::open(std::process::id()).unwrap();
        let mut client = native::connect(&format!("{session}-in"), &owner, 2).unwrap();
        let output = reader(native::connect(&format!("{session}-out"), &owner, 1).unwrap());
        let result = rx.recv_timeout(Duration::from_secs(2)).unwrap();
        // Also release a synchronous reader on failure, so the fixture cannot leave a stuck thread.
        let _ = client.write_all(b"\n");
        assert!(result.is_ok(), "{result:?}");
        assert_eq!(
            serde_json::from_str::<Value>(&output.recv_timeout(Duration::from_secs(2)).unwrap())
                .unwrap()["hello"],
            true
        );
    }
    struct FakeNetwork {
        live: Vec<crate::plan::Iface>,
        writes: usize,
        fail_at: Option<usize>,
        journal: std::path::PathBuf,
    }
    impl Network for FakeNetwork {
        fn read(&self) -> io::Result<Vec<crate::plan::Iface>> {
            Ok(self.live.clone())
        }
        fn apply(&mut self, guid: &str, automatic: bool, metric: u32) -> io::Result<()> {
            // Every fake OS write must observe a durable, parseable before-image first.
            let saved = parse_ledger(&std::fs::read_to_string(&self.journal)?)?;
            assert!(saved.transaction.is_some());
            self.writes += 1;
            if self.fail_at == Some(self.writes) {
                return Err(io::Error::other("injected Set failure"));
            }
            let row = self.live.iter_mut().find(|r| r.guid == guid).unwrap();
            row.metric = metric;
            row.automatic = automatic;
            Ok(())
        }
    }
    fn fixture(name: &str) -> (Ledger, FakeNetwork) {
        let a = "0664f5de-4572-4b23-81fa-76ad68c37634";
        let b = "ca2d5470-bdbc-49b9-87fa-4f678c0d7c3d";
        let baseline = vec![
            Row {
                guid: a.into(),
                metric: 10,
                automatic: true,
            },
            Row {
                guid: b.into(),
                metric: 50,
                automatic: true,
            },
        ];
        let journal =
            std::env::temp_dir().join(format!("twinether-auto-{}-{name}.json", std::process::id()));
        let live = baseline
            .iter()
            .map(|r| crate::plan::Iface {
                guid: r.guid.clone(),
                metric: r.metric,
                automatic: r.automatic,
                route_metric: 10,
                physical: true,
                connected: true,
                has_default: true,
            })
            .collect();
        (
            Ledger {
                version: 2,
                session: a.into(),
                preferred: a.into(),
                backup: b.into(),
                applied: baseline.clone(),
                baseline,
                transaction: None,
            },
            FakeNetwork {
                live,
                writes: 0,
                fail_at: None,
                journal,
            },
        )
    }
    #[test]
    fn partial_apply_survives_reload_and_restores_original_automatic_flags() {
        let (mut ledger, mut network) = fixture("partial");
        let path = network.journal.clone();
        let desired = auto_plan::plan(&ledger.baseline, &network.live, &ledger.backup).unwrap();
        network.fail_at = Some(2);
        assert!(write_rows(&mut network, &path, &mut ledger, desired).is_err());
        assert!(!network.live[0].automatic);
        assert!(network.live[1].automatic);
        let mut reloaded = parse_ledger(&std::fs::read_to_string(&path).unwrap()).unwrap();
        network.fail_at = None;
        let baseline = reloaded.baseline.clone();
        restore_to(&mut network, &path, &mut reloaded, baseline, true).unwrap();
        assert!(network.live.iter().all(|r| r.automatic));
        assert!(!path.exists());
    }
    #[test]
    fn external_changes_are_never_overwritten_and_recovery_state_is_retained() {
        let (mut ledger, mut network) = fixture("conflict");
        let path = network.journal.clone();
        let desired = auto_plan::plan(&ledger.baseline, &network.live, &ledger.backup).unwrap();
        write_rows(&mut network, &path, &mut ledger, desired).unwrap();
        network.live[0].metric = 987;
        let baseline = ledger.baseline.clone();
        assert!(restore_to(&mut network, &path, &mut ledger, baseline, true).is_err());
        assert_eq!(network.live[0].metric, 987);
        assert!(path.exists());
        std::fs::remove_file(path).unwrap();
    }
    #[test]
    fn journal_failure_prevents_every_os_write() {
        let (mut ledger, mut network) = fixture("persist");
        let path = network.journal.join("nonexistent-parent/state.json");
        let desired = auto_plan::plan(&ledger.baseline, &network.live, &ledger.backup).unwrap();
        assert!(write_rows(&mut network, &path, &mut ledger, desired).is_err());
        assert_eq!(network.writes, 0);
    }
    #[test]
    fn recovery_rejects_missing_duplicate_or_out_of_range_rows() {
        let a = "0664f5de-4572-4b23-81fa-76ad68c37634";
        let b = "ca2d5470-bdbc-49b9-87fa-4f678c0d7c3d";
        let rows = vec![
            Row {
                guid: a.into(),
                metric: 10,
                automatic: true,
            },
            Row {
                guid: b.into(),
                metric: 50,
                automatic: false,
            },
        ];
        let ledger = Ledger {
            version: 2,
            session: a.into(),
            preferred: a.into(),
            backup: b.into(),
            baseline: rows.clone(),
            applied: rows,
            transaction: None,
        };
        let text = serde_json::to_string(&ledger).unwrap();
        assert!(parse_ledger(&text).is_ok());
        let mut invalid = serde_json::to_value(&ledger).unwrap();
        invalid["baseline"][0]["metric"] = json!(10000);
        assert!(parse_ledger(&invalid.to_string()).is_err());
        invalid = serde_json::to_value(&ledger).unwrap();
        invalid["baseline"][1]["guid"] = json!(a);
        assert!(parse_ledger(&invalid.to_string()).is_err());
        invalid = serde_json::to_value(&ledger).unwrap();
        invalid["command"] = json!("shell");
        assert!(parse_ledger(&invalid.to_string()).is_err());
    }
}
