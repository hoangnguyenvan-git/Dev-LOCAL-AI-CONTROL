use chrono::DateTime;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs::File;
use std::io::{BufRead, BufReader, Read, Seek, SeekFrom};
use std::path::Path;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SessionMetaInfo {
    pub creator_account_id: String,
    pub created_unix: Option<i64>,
    pub is_forked: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ParsedRateWindow {
    pub window: String,
    pub used_percent: f64,
    pub window_minutes: Option<i64>,
    pub resets_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ParsedRateLimits {
    pub captured_at: String,
    pub plan_type: Option<String>,
    pub windows: Vec<ParsedRateWindow>,
}

fn extract_window(obj: &Value, window_name: &str) -> Option<ParsedRateWindow> {
    let entry = obj.get(window_name)?;
    if entry.is_null() {
        return None;
    }
    let used_percent = entry.get("used_percent")?.as_f64()?;
    let resets_at = entry.get("resets_at")?.as_i64()?;
    let window_minutes = entry.get("window_minutes").and_then(|v| v.as_i64());
    let mapped_name = match window_name {
        "primary" => "5h",
        "secondary" => "weekly",
        other => other,
    };

    Some(ParsedRateWindow {
        window: mapped_name.to_string(),
        used_percent: used_percent.clamp(0.0, 100.0),
        window_minutes,
        resets_at,
    })
}

/// Parses a single Codex session JSONL line in read-only mode.
/// Returns `None` for non-`token_count` events, null `rate_limits`, or malformed JSON.
pub fn parse_codex_line(line: &str) -> Option<ParsedRateLimits> {
    let trimmed = line.trim();
    if trimmed.is_empty() {
        return None;
    }

    let root: Value = serde_json::from_str(trimmed).ok()?;
    let captured_at = root.get("timestamp")?.as_str()?.trim().to_string();
    if captured_at.is_empty() {
        return None;
    }

    let payload = root.get("payload")?;
    if payload.get("type")?.as_str()? != "token_count" {
        return None;
    }

    let rate_limits = payload.get("rate_limits")?;
    if rate_limits.is_null() || !rate_limits.is_object() {
        return None;
    }

    let plan_type = rate_limits
        .get("plan_type")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());

    let mut windows = Vec::with_capacity(2);
    if let Some(primary) = extract_window(rate_limits, "primary") {
        windows.push(primary);
    }
    if let Some(secondary) = extract_window(rate_limits, "secondary") {
        windows.push(secondary);
    }

    if windows.is_empty() {
        return None;
    }

    Some(ParsedRateLimits {
        captured_at,
        plan_type,
        windows,
    })
}

/// Incrementally reads complete lines from `start_offset` without modifying or locking the file.
/// Returns `(new_offset, parsed_records)`.
pub fn read_jsonl_incremental(
    path: &Path,
    start_offset: u64,
) -> std::io::Result<(u64, Vec<ParsedRateLimits>)> {
    let mut file = File::open(path)?;
    let file_len = file.metadata()?.len();

    let effective_offset = if file_len < start_offset {
        0
    } else {
        start_offset
    };

    if file_len == effective_offset {
        return Ok((effective_offset, Vec::new()));
    }

    file.seek(SeekFrom::Start(effective_offset))?;
    let mut buf = Vec::with_capacity((file_len - effective_offset) as usize);
    file.read_to_end(&mut buf)?;

    // Only consume up to the last newline so partial writes in progress are deferred cleanly.
    let last_newline = match buf.iter().rposition(|&b| b == b'\n') {
        Some(pos) => pos,
        None => return Ok((effective_offset, Vec::new())),
    };

    let complete_slice = &buf[..=last_newline];
    let text = String::from_utf8_lossy(complete_slice);
    let mut results = Vec::new();
    for line in text.lines() {
        if let Some(parsed) = parse_codex_line(line) {
            results.push(parsed);
        }
    }

    let next_offset = effective_offset + (last_newline as u64) + 1;
    Ok((next_offset, results))
}

/// Parses a `session_meta` JSONL line to extract `creator_account_id`, session creation
/// timestamp, and whether the session was forked (`history_base` or `forked_from_id` present).
pub fn parse_session_meta(line: &str) -> Option<SessionMetaInfo> {
    let trimmed = line.trim();
    if trimmed.is_empty() {
        return None;
    }
    let root: Value = serde_json::from_str(trimmed).ok()?;
    if root.get("type")?.as_str()? != "session_meta" {
        return None;
    }
    let payload = root.get("payload")?;
    let cid = payload.get("creator_account_id")?.as_str()?.trim();
    if cid.is_empty() {
        return None;
    }

    let created_unix = root
        .get("timestamp")
        .or_else(|| payload.get("timestamp"))
        .and_then(|v| v.as_str())
        .and_then(|s| DateTime::parse_from_rfc3339(s.trim()).ok())
        .map(|dt| dt.timestamp());

    let is_forked = payload.get("history_base").is_some_and(|v| !v.is_null())
        || payload.get("forked_from_id").is_some_and(|v| !v.is_null());

    Some(SessionMetaInfo {
        creator_account_id: cid.to_string(),
        created_unix,
        is_forked,
    })
}

/// Opens a Codex session JSONL file read-only and scans up to the first 10 lines
/// for `session_meta`.
pub fn read_session_meta(path: &Path) -> Option<SessionMetaInfo> {
    let file = File::open(path).ok()?;
    let mut reader = BufReader::new(file);
    let mut line = String::new();
    for _ in 0..10 {
        line.clear();
        let n = reader.read_line(&mut line).ok()?;
        if n == 0 {
            break;
        }
        if let Some(meta) = parse_session_meta(&line) {
            return Some(meta);
        }
    }
    None
}

/// Parses a `session_meta` JSONL line to extract `payload.creator_account_id` (an opaque UUID,
/// never an email or credential). Returns `None` for other event types or missing/malformed fields.
pub fn parse_session_meta_account_id(line: &str) -> Option<String> {
    parse_session_meta(line).map(|m| m.creator_account_id)
}

/// Opens a Codex session JSONL file read-only and scans up to the first 10 lines
/// for `session_meta.payload.creator_account_id`.
pub fn read_session_creator_account_id(path: &Path) -> Option<String> {
    read_session_meta(path).map(|m| m.creator_account_id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_real_codex_token_count_sample() {
        let sample = r#"{"timestamp":"2026-11-26T14:45:28.496Z","payload":{"type":"token_count","rate_limits":{"limit_id":"codex","limit_name":null,"primary":{"used_percent":7.0,"window_minutes":300,"resets_at":1795722275},"secondary":{"used_percent":1.0,"window_minutes":10080,"resets_at":1796309075},"credits":{"has_credits":false,"unlimited":false,"balance":"0"},"individual_limit":null,"spend_control_reached":null,"plan_type":"plus","rate_limit_reached_type":null}}}"#;

        let parsed = parse_codex_line(sample).expect("sample token_count line should parse");
        assert_eq!(parsed.captured_at, "2026-11-26T14:45:28.496Z");
        assert_eq!(parsed.plan_type.as_deref(), Some("plus"));
        assert_eq!(parsed.windows.len(), 2);

        let w5h = &parsed.windows[0];
        assert_eq!(w5h.window, "5h");
        assert!((w5h.used_percent - 7.0).abs() < f64::EPSILON);
        assert_eq!(w5h.window_minutes, Some(300));
        assert_eq!(w5h.resets_at, 1795722275);

        let w_week = &parsed.windows[1];
        assert_eq!(w_week.window, "weekly");
        assert!((w_week.used_percent - 1.0).abs() < f64::EPSILON);
        assert_eq!(w_week.window_minutes, Some(10080));
        assert_eq!(w_week.resets_at, 1796309075);
    }

    #[test]
    fn skips_malformed_jsonl_lines() {
        assert!(parse_codex_line("").is_none());
        assert!(parse_codex_line("{invalid json truncated").is_none());
        assert!(parse_codex_line(r#"{"timestamp":"2026-11-26T14:45:28.496Z","payload":{"type":"message"}}"#).is_none());
    }

    #[test]
    fn skips_token_count_with_null_rate_limits() {
        let line = r#"{"timestamp":"2026-11-26T14:45:28.496Z","payload":{"type":"token_count","rate_limits":null}}"#;
        assert!(parse_codex_line(line).is_none());
    }

    #[test]
    fn parses_session_meta_creator_account_id() {
        let valid = r#"{"timestamp":"2026-11-28T06:43:16.000Z","type":"session_meta","payload":{"creator_account_id":"c1d64041-1111-2222-3333-444455556666","creator_user_id":"user-qlu52"}}"#;
        assert_eq!(
            parse_session_meta_account_id(valid).as_deref(),
            Some("c1d64041-1111-2222-3333-444455556666")
        );

        let non_meta = r#"{"timestamp":"2026-11-28T06:43:20.000Z","type":"event_msg","payload":{"type":"token_count"}}"#;
        assert!(parse_session_meta_account_id(non_meta).is_none());

        let missing = r#"{"timestamp":"2026-11-28T06:43:16.000Z","type":"session_meta","payload":{"creator_account_id":"   "}}"#;
        assert!(parse_session_meta_account_id(missing).is_none());
        assert!(parse_session_meta_account_id("{bad json").is_none());
    }

    #[test]
    fn parses_session_meta_fresh_vs_forked() {
        let fresh = r#"{"timestamp":"2026-12-02T05:14:37.928Z","type":"session_meta","payload":{"creator_account_id":"cid-1","history_mode":"paginated"}}"#;
        let info = parse_session_meta(fresh).expect("fresh session_meta should parse");
        assert_eq!(info.creator_account_id, "cid-1");
        assert_eq!(info.created_unix, Some(1_796_188_477));
        assert!(!info.is_forked);

        let forked_base = r#"{"timestamp":"2026-12-01T06:58:34.759Z","type":"session_meta","payload":{"creator_account_id":"cid-2","history_base":{"items":[]}}}"#;
        let info_fb = parse_session_meta(forked_base).expect("forked history_base should parse");
        assert!(info_fb.is_forked);

        let forked_id = r#"{"timestamp":"2026-12-01T06:58:34.759Z","type":"session_meta","payload":{"creator_account_id":"cid-3","forked_from_id":"thread-0"}}"#;
        let info_fi = parse_session_meta(forked_id).expect("forked_from_id should parse");
        assert!(info_fi.is_forked);
    }
}
