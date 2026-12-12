//! Rollback state: strict parse, atomic write, never overwrite a pending state.
use serde_json::{Value, json};
use std::{collections::HashSet, fs, io, path::Path};

pub const VERSION: u64 = 1;
const MAX_ROWS: usize = 16;

#[derive(Debug, PartialEq, Clone, serde::Serialize, serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Row {
    pub guid: String,
    pub metric: u32,
    pub automatic: bool,
}

#[derive(Debug, PartialEq)]
pub struct State {
    pub target: String,
    pub created: u64,
    pub rows: Vec<Row>,
}

/// Accepts `{GUID}` or `GUID` in any case; returns lowercase without braces.
/// Strict: exactly 8-4-4-4-12 hex digits, nothing else.
pub fn canon_guid(text: &str) -> Option<String> {
    let t = text
        .strip_prefix('{')
        .map_or(text, |r| r.strip_suffix('}').unwrap_or(r));
    if text.starts_with('{') != text.ends_with('}') {
        return None;
    }
    let groups: Vec<&str> = t.split('-').collect();
    let want = [8, 4, 4, 4, 12];
    if groups.len() != 5
        || groups
            .iter()
            .zip(want)
            .any(|(g, n)| g.len() != n || !g.bytes().all(|b| b.is_ascii_hexdigit()))
    {
        return None;
    }
    Some(t.to_ascii_lowercase())
}

fn bad(what: &str) -> io::Error {
    io::Error::other(format!("invalid state file: {what}"))
}

pub fn to_json(state: &State) -> String {
    json!({
        "version": VERSION,
        "target": state.target,
        "created": state.created,
        "rows": state.rows.iter().map(|r| json!({
            "guid": r.guid, "metric": r.metric, "automatic": r.automatic
        })).collect::<Vec<_>>(),
    })
    .to_string()
}

/// Every field must be present and valid. Never fill in defaults for a real interface.
pub fn parse(text: &str) -> io::Result<State> {
    let v: Value = serde_json::from_str(text).map_err(|_| bad("not JSON"))?;
    if v["version"].as_u64() != Some(VERSION) {
        return Err(bad("version"));
    }
    let target = v["target"]
        .as_str()
        .and_then(canon_guid)
        .ok_or_else(|| bad("target"))?;
    let created = v["created"].as_u64().ok_or_else(|| bad("created"))?;
    let raw = v["rows"].as_array().ok_or_else(|| bad("rows"))?;
    if raw.is_empty() || raw.len() > MAX_ROWS {
        return Err(bad("rows count"));
    }
    let mut seen = HashSet::new();
    let mut rows = Vec::new();
    for r in raw {
        let guid = r["guid"]
            .as_str()
            .and_then(canon_guid)
            .ok_or_else(|| bad("row guid"))?;
        let metric = r["metric"]
            .as_u64()
            .filter(|m| *m <= 9999)
            .ok_or_else(|| bad("row metric"))? as u32;
        let automatic = r["automatic"]
            .as_bool()
            .ok_or_else(|| bad("row automatic"))?;
        if !seen.insert(guid.clone()) {
            return Err(bad("duplicate guid"));
        }
        rows.push(Row {
            guid,
            metric,
            automatic,
        });
    }
    Ok(State {
        target,
        created,
        rows,
    })
}

/// Atomic (temp + rename). Refuses when a state already exists: a new snapshot would
/// capture already-modified values as the "original".
pub fn save_new(path: &Path, state: &State) -> io::Result<()> {
    if path.exists() {
        return Err(io::Error::other(
            "a saved state already exists; restore it before changing again",
        ));
    }
    write_atomic(path, &to_json(state))
}

/// Atomic replace, for result files.
pub fn write_atomic(path: &Path, text: &str) -> io::Result<()> {
    let tmp = path.with_extension("tmp");
    fs::write(&tmp, text)?;
    fs::rename(&tmp, path)
}

#[cfg(test)]
mod tests {
    use super::*;

    const G1: &str = "0664f5de-4572-4b23-81fa-76ad68c37634";
    const G2: &str = "ca2d5470-bdbc-49b9-87fa-4f678c0d7c3d";

    fn sample() -> State {
        State {
            target: G2.into(),
            created: 1,
            rows: vec![Row {
                guid: G1.into(),
                metric: 10,
                automatic: false,
            }],
        }
    }

    #[test]
    fn guid_is_strict_and_canonical() {
        assert_eq!(
            canon_guid(&format!("{{{}}}", G1.to_uppercase())).unwrap(),
            G1
        );
        assert_eq!(canon_guid(&G1.to_uppercase()).unwrap(), G1);
        for bad in [
            "",
            "{}",
            "0664f5de",
            &format!("{{{G1}"),
            &format!("{G1}}}"),
            &format!("{G1}x"),
            &G1.replace('-', ""),
            "0664f5de-4572-4b23-81fa-76ad68c3763g",
            "..\\..\\evil",
            "0664f5de-4572-4b23-81fa-76ad68c37634 ",
        ] {
            assert!(canon_guid(bad).is_none(), "should refuse {bad:?}");
        }
    }

    #[test]
    fn round_trips() {
        assert_eq!(parse(&to_json(&sample())).unwrap(), sample());
    }

    #[test]
    fn refuses_anything_incomplete_or_out_of_range() {
        let good = to_json(&sample());
        let mut cases = vec![
            String::new(),
            "{".into(),
            good[..good.len() / 2].to_string(),
            good.replace("\"version\":1", "\"version\":2"),
            good.replace("\"metric\":10", "\"metric\":10000"),
            good.replace("\"metric\":10", "\"metric\":-1"),
            good.replace("\"metric\":10", "\"metric\":\"10\""),
            good.replace("\"automatic\":false", "\"automatic\":0"),
            good.replace(G1, "not-a-guid"),
            good.replace("\"rows\":[", "\"rows\":[],\"x\":["),
        ];
        for key in ["version", "target", "created", "rows"] {
            let mut v: Value = serde_json::from_str(&good).unwrap();
            v.as_object_mut().unwrap().remove(key);
            cases.push(v.to_string());
        }
        for row_key in ["guid", "metric", "automatic"] {
            let mut v: Value = serde_json::from_str(&good).unwrap();
            v["rows"][0].as_object_mut().unwrap().remove(row_key);
            cases.push(v.to_string());
        }
        for c in cases {
            assert!(parse(&c).is_err(), "should refuse: {c}");
        }
    }

    #[test]
    fn refuses_one_corrupt_row_among_good_ones_and_duplicates() {
        let mut v: Value = serde_json::from_str(&to_json(&sample())).unwrap();
        v["rows"] = json!([
            {"guid": G1, "metric": 10, "automatic": false},
            {"guid": G2, "metric": 50}
        ]);
        assert!(parse(&v.to_string()).is_err());
        v["rows"] = json!([
            {"guid": G1, "metric": 10, "automatic": false},
            {"guid": G1.to_uppercase(), "metric": 20, "automatic": false}
        ]);
        assert!(parse(&v.to_string()).is_err());
        v["rows"] = json!([]);
        assert!(parse(&v.to_string()).is_err());
    }

    #[test]
    fn save_is_atomic_and_never_overwrites_a_pending_state() {
        let dir = std::env::temp_dir().join(format!("metric-helper-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("state.json");
        save_new(&path, &sample()).unwrap();
        assert!(!dir.join("state.tmp").exists());
        let first = fs::read_to_string(&path).unwrap();
        let mut other = sample();
        other.rows[0].metric = 999;
        assert!(save_new(&path, &other).is_err());
        assert_eq!(fs::read_to_string(&path).unwrap(), first);
        fs::remove_dir_all(&dir).unwrap();
    }
}
