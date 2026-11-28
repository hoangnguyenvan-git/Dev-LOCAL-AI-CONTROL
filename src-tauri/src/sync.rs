use crate::account_router::ANCHOR_TOLERANCE_SECS;
use crate::db::{normalize_utc_iso, Account, DbState};
use chrono::{Duration as ChronoDuration, SecondsFormat, Utc};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::Path;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncAccountInfo {
    pub sync_key: String,
    pub label: String,
    pub provider: String,
    pub source: String,
    pub folder_name: Option<String>,
    pub color: String,
    #[serde(default)]
    pub weekly_anchor: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncSnapshotItem {
    pub sync_key: String,
    pub captured_at: String,
    pub window: String,
    pub used_percent: f64,
    pub resets_at: i64,
    pub plan_type: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncBundle {
    pub schema_version: u32,
    pub machine_id: String,
    pub machine_name: String,
    pub exported_at: String,
    pub accounts: Vec<SyncAccountInfo>,
    pub snapshots: Vec<SyncSnapshotItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncResult {
    pub imported_snapshots: usize,
    pub imported_accounts: usize,
    pub peer_files_read: usize,
    pub exported: bool,
}

fn normalize_label(label: &str) -> String {
    label
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}

fn folder_basename(path: Option<&str>) -> Option<String> {
    let raw = path?.trim();
    if raw.is_empty() {
        return None;
    }
    let trimmed = raw.trim_end_matches(['\\', '/']);
    Path::new(trimmed)
        .file_name()
        .and_then(|n| n.to_str())
        .map(|s| s.to_string())
        .filter(|s| !s.is_empty())
}

pub fn compute_sync_key(account: &Account) -> String {
    if account.provider == "codex" {
        if let Some(folder) = folder_basename(account.path.as_deref()) {
            return format!("codex:{}", folder.to_lowercase());
        }
    }
    format!("{}:{}", account.provider, normalize_label(&account.label))
}

fn compute_folder_counts(accounts: &[Account]) -> HashMap<String, usize> {
    let mut counts = HashMap::new();
    for acc in accounts {
        if acc.provider == "codex" {
            if let Some(folder) = folder_basename(acc.path.as_deref()) {
                *counts.entry(folder.to_lowercase()).or_insert(0) += 1;
            }
        }
    }
    counts
}

fn compute_sync_key_with_counts(
    account: &Account,
    folder_counts: &HashMap<String, usize>,
) -> String {
    if account.provider == "codex" {
        if let Some(folder) = folder_basename(account.path.as_deref()) {
            let low = folder.to_lowercase();
            if folder_counts.get(&low).copied().unwrap_or(0) > 1 {
                return format!("codex:{low}:{}", normalize_label(&account.label));
            }
            return format!("codex:{low}");
        }
    }
    format!("{}:{}", account.provider, normalize_label(&account.label))
}

fn has_anchor_conflict(local: Option<i64>, remote: Option<i64>, now_unix: i64) -> bool {
    match (local, remote) {
        (Some(la), Some(ra)) if la > now_unix && ra > now_unix => {
            (la - ra).abs() > ANCHOR_TOLERANCE_SECS
        }
        _ => false,
    }
}

fn current_machine_name() -> String {
    std::env::var("COMPUTERNAME")
        .ok()
        .filter(|s| !s.trim().is_empty())
        .or_else(|| {
            std::env::var("HOSTNAME")
                .ok()
                .filter(|s| !s.trim().is_empty())
        })
        .unwrap_or_else(|| "PC".to_string())
}

pub fn build_bundle(db: &DbState, include_synced: bool) -> Result<SyncBundle, String> {
    let machine_id = db.get_or_create_machine_id()?;
    let accounts = db.list_accounts()?;
    let folder_counts = compute_folder_counts(&accounts);
    let mut id_to_key = HashMap::with_capacity(accounts.len());
    let mut sync_accounts = Vec::with_capacity(accounts.len());

    for acc in &accounts {
        let key = compute_sync_key_with_counts(acc, &folder_counts);
        id_to_key.insert(acc.id.clone(), key.clone());
        sync_accounts.push(SyncAccountInfo {
            sync_key: key,
            label: acc.label.clone(),
            provider: acc.provider.clone(),
            source: acc.source.clone(),
            folder_name: folder_basename(acc.path.as_deref()),
            color: acc.color.clone(),
            weekly_anchor: acc.weekly_anchor,
        });
    }

    let cutoff = (Utc::now() - ChronoDuration::days(10))
        .to_rfc3339_opts(SecondsFormat::Millis, true);
    let recent = db.list_recent_snapshots_all(&cutoff)?;
    let mut sync_snapshots = Vec::new();

    for snap in recent {
        if !include_synced {
            if let Some(ref src) = snap.source_file {
                if src.starts_with("sync:") {
                    continue;
                }
            }
        }
        let Some(sync_key) = id_to_key.get(&snap.account_id) else {
            continue;
        };
        sync_snapshots.push(SyncSnapshotItem {
            sync_key: sync_key.clone(),
            captured_at: normalize_utc_iso(&snap.captured_at),
            window: snap.window,
            used_percent: snap.used_percent,
            resets_at: snap.resets_at,
            plan_type: snap.plan_type,
        });
    }

    Ok(SyncBundle {
        schema_version: 1,
        machine_id,
        machine_name: current_machine_name(),
        exported_at: Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true),
        accounts: sync_accounts,
        snapshots: sync_snapshots,
    })
}

fn sanitize_machine_id(id: &str) -> String {
    id.chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect()
}

pub fn export_to_folder(db: &DbState, sync_dir: &Path) -> Result<(), String> {
    std::fs::create_dir_all(sync_dir)
        .map_err(|e| format!("Không thể tạo thư mục đồng bộ: {e}"))?;
    let bundle = build_bundle(db, false)?;
    let safe_id = sanitize_machine_id(&bundle.machine_id);
    let final_path = sync_dir.join(format!("quota_pulse_node_{safe_id}.json"));
    let tmp_path = sync_dir.join(format!("quota_pulse_node_{safe_id}.tmp"));
    let payload = serde_json::to_string_pretty(&bundle).map_err(|e| e.to_string())?;
    std::fs::write(&tmp_path, payload)
        .map_err(|e| format!("Không thể ghi file đồng bộ tạm: {e}"))?;
    std::fs::rename(&tmp_path, &final_path)
        .map_err(|e| format!("Không thể hoàn tất ghi file đồng bộ: {e}"))?;
    Ok(())
}

pub fn import_bundle(
    db: &DbState,
    bundle: &SyncBundle,
    my_machine_id: &str,
    skip_self: bool,
) -> Result<(usize, usize), String> {
    if skip_self && bundle.machine_id == my_machine_id {
        return Ok((0, 0));
    }

    let settings = db.get_settings().unwrap_or_default();
    let mut local_accounts = db.list_accounts()?;
    let folder_counts = compute_folder_counts(&local_accounts);
    let now_unix = Utc::now().timestamp();
    let mut remote_to_local_id: HashMap<String, String> = HashMap::new();
    let mut by_sync_key: HashMap<String, usize> = HashMap::new();
    let mut by_provider_label: HashMap<(String, String), usize> = HashMap::new();

    for (idx, acc) in local_accounts.iter().enumerate() {
        by_sync_key.insert(compute_sync_key_with_counts(acc, &folder_counts), idx);
        by_provider_label.insert((acc.provider.clone(), normalize_label(&acc.label)), idx);
    }

    let mut imported_accounts = 0usize;
    for remote_acc in &bundle.accounts {
        if remote_to_local_id.contains_key(&remote_acc.sync_key) {
            continue;
        }

        // 1. Prefer matching unexpired codex weekly_anchor across machines (even if labels/folders differ)
        if remote_acc.provider == "codex" {
            if let Some(ra) = remote_acc.weekly_anchor.filter(|&a| a > now_unix) {
                if let Some(matched) = local_accounts.iter().find(|acc| {
                    acc.provider == "codex"
                        && acc
                            .weekly_anchor
                            .map(|la| (la - ra).abs() <= ANCHOR_TOLERANCE_SECS)
                            .unwrap_or(false)
                }) {
                    remote_to_local_id.insert(remote_acc.sync_key.clone(), matched.id.clone());
                    continue;
                }
            }
        }

        // 2. Match by sync_key if there is no conflicting unexpired weekly_anchor
        if let Some(&idx) = by_sync_key.get(&remote_acc.sync_key) {
            let local_acc = &local_accounts[idx];
            if !has_anchor_conflict(local_acc.weekly_anchor, remote_acc.weekly_anchor, now_unix) {
                remote_to_local_id.insert(remote_acc.sync_key.clone(), local_acc.id.clone());
                continue;
            }
        }

        // 3. Match by (provider, normalized label) if there is no conflicting unexpired weekly_anchor
        let label_key = (
            remote_acc.provider.clone(),
            normalize_label(&remote_acc.label),
        );
        if let Some(&idx) = by_provider_label.get(&label_key) {
            let local_acc = &local_accounts[idx];
            if !has_anchor_conflict(local_acc.weekly_anchor, remote_acc.weekly_anchor, now_unix) {
                remote_to_local_id.insert(remote_acc.sync_key.clone(), local_acc.id.clone());
                continue;
            }
        }

        let provider = if remote_acc.provider == "antigravity" {
            "antigravity".to_string()
        } else {
            "codex".to_string()
        };
        let source = if remote_acc.source == "manual" {
            "manual".to_string()
        } else {
            "codex_home".to_string()
        };
        let mut created = db.add_account(
            remote_acc.label.clone(),
            provider,
            source,
            None,
            remote_acc.color.clone(),
        )?;
        if remote_acc.weekly_anchor.is_some() {
            let _ = db.set_account_identity(&created.id, remote_acc.weekly_anchor, None, None);
            created.weekly_anchor = remote_acc.weekly_anchor;
        }
        let new_idx = local_accounts.len();
        remote_to_local_id.insert(remote_acc.sync_key.clone(), created.id.clone());
        by_sync_key.insert(remote_acc.sync_key.clone(), new_idx);
        by_provider_label.insert(label_key, new_idx);
        local_accounts.push(created);
        imported_accounts += 1;
    }

    let source_tag = format!("sync:{}", bundle.machine_name);
    let mut imported_snapshots = 0usize;

    for item in &bundle.snapshots {
        if item.window != "5h" && item.window != "weekly" {
            continue;
        }
        let Some(account_id) = remote_to_local_id.get(&item.sync_key) else {
            continue;
        };
        let inserted = db.insert_synced_snapshot(
            account_id,
            &item.captured_at,
            &item.window,
            item.used_percent,
            item.resets_at,
            item.plan_type.as_deref(),
            &source_tag,
        )?;
        if inserted {
            imported_snapshots += 1;
            // Silently mark alerts so importing peer history does not trigger duplicate OS notifications.
            if now_unix >= item.resets_at {
                let _ = db.mark_alert_if_new(account_id, &item.window, item.resets_at, "reset");
            } else {
                if item.used_percent >= settings.notify_threshold_2 {
                    let _ = db.mark_alert_if_new(account_id, &item.window, item.resets_at, "crit");
                }
                if item.used_percent >= settings.notify_threshold_1 {
                    let _ = db.mark_alert_if_new(account_id, &item.window, item.resets_at, "warn");
                }
            }
        }
    }

    Ok((imported_snapshots, imported_accounts))
}

pub fn import_from_folder(db: &DbState, sync_dir: &Path) -> Result<(usize, usize, usize), String> {
    if !sync_dir.exists() || !sync_dir.is_dir() {
        return Ok((0, 0, 0));
    }
    let my_machine_id = db.get_or_create_machine_id()?;
    let entries = std::fs::read_dir(sync_dir)
        .map_err(|e| format!("Không thể đọc thư mục đồng bộ: {e}"))?;

    let mut total_snaps = 0usize;
    let mut total_accs = 0usize;
    let mut peer_files = 0usize;

    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        if !name.starts_with("quota_pulse_node_") || !name.ends_with(".json") {
            continue;
        }
        let Ok(raw) = std::fs::read_to_string(&path) else {
            continue;
        };
        let Ok(bundle) = serde_json::from_str::<SyncBundle>(&raw) else {
            continue;
        };
        if bundle.machine_id == my_machine_id {
            continue;
        }
        peer_files += 1;
        let (snaps, accs) = import_bundle(db, &bundle, &my_machine_id, true)?;
        total_snaps += snaps;
        total_accs += accs;
    }

    Ok((total_snaps, total_accs, peer_files))
}

pub fn sync_with_folder(db: &DbState, sync_dir: &Path) -> Result<SyncResult, String> {
    let (imported_snapshots, imported_accounts, peer_files_read) =
        import_from_folder(db, sync_dir)?;
    export_to_folder(db, sync_dir)?;
    Ok(SyncResult {
        imported_snapshots,
        imported_accounts,
        peer_files_read,
        exported: true,
    })
}

pub fn export_to_file(db: &DbState, file_path: &Path) -> Result<usize, String> {
    let bundle = build_bundle(db, true)?;
    let count = bundle.snapshots.len();
    let payload = serde_json::to_string_pretty(&bundle).map_err(|e| e.to_string())?;
    std::fs::write(file_path, payload)
        .map_err(|e| format!("Không thể lưu file snapshot: {e}"))?;
    Ok(count)
}

pub fn import_from_file(db: &DbState, file_path: &Path) -> Result<SyncResult, String> {
    let raw = std::fs::read_to_string(file_path)
        .map_err(|e| format!("Không thể đọc file snapshot: {e}"))?;
    let bundle: SyncBundle = serde_json::from_str(&raw)
        .map_err(|e| format!("File snapshot không đúng định dạng: {e}"))?;
    let my_machine_id = db.get_or_create_machine_id()?;
    let (imported_snapshots, imported_accounts) =
        import_bundle(db, &bundle, &my_machine_id, false)?;
    Ok(SyncResult {
        imported_snapshots,
        imported_accounts,
        peer_files_read: 1,
        exported: false,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::codex_parser::{ParsedRateLimits, ParsedRateWindow};
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_dir(name: &str) -> std::path::PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("quota_pulse_test_{name}_{nanos}"));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn matches_accounts_across_different_windows_paths_via_sync_key() {
        let dir_a = temp_dir("pc_a");
        let dir_b = temp_dir("pc_b");
        let sync_dir = temp_dir("sync_shared");

        let db_a = DbState::open(&dir_a.join("a.db")).unwrap();
        let db_b = DbState::open(&dir_b.join("b.db")).unwrap();

        let acc_a = db_a
            .add_account(
                "Codex Công Ty 2".to_string(),
                "codex".to_string(),
                "codex_home".to_string(),
                Some(r"C:\Users\CongTy\.codex-2".to_string()),
                "#6366F1".to_string(),
            )
            .unwrap();

        let _acc_b = db_b
            .add_account(
                "Codex Nhà Số 2".to_string(),
                "codex".to_string(),
                "codex_home".to_string(),
                Some(r"D:\Profiles\.codex-2".to_string()),
                "#0EA5E9".to_string(),
            )
            .unwrap();

        let future_reset = Utc::now().timestamp() + 3600;
        let now_iso = Utc::now().to_rfc3339();
        db_a.insert_parsed_snapshots(
            &acc_a.id,
            "rollout-1.jsonl",
            &[ParsedRateLimits {
                captured_at: now_iso,
                plan_type: Some("plus".to_string()),
                windows: vec![ParsedRateWindow {
                    window: "5h".to_string(),
                    used_percent: 42.0,
                    window_minutes: Some(300),
                    resets_at: future_reset,
                }],
            }],
        )
        .unwrap();

        export_to_folder(&db_a, &sync_dir).unwrap();
        let res = sync_with_folder(&db_b, &sync_dir).unwrap();
        assert_eq!(res.imported_accounts, 0);
        assert_eq!(res.imported_snapshots, 1);
        assert_eq!(db_b.list_accounts().unwrap().len(), 1);

        let statuses_b = db_b.get_latest_statuses().unwrap();
        assert_eq!(statuses_b[0].window_5h.as_ref().unwrap().used_percent, 42.0);

        let _ = std::fs::remove_dir_all(dir_a);
        let _ = std::fs::remove_dir_all(dir_b);
        let _ = std::fs::remove_dir_all(sync_dir);
    }

    #[test]
    fn older_snapshot_and_clock_skew_never_overwrite_newer_cycle_and_import_is_idempotent() {
        let dir_a = temp_dir("skew_a");
        let dir_b = temp_dir("skew_b");
        let sync_dir = temp_dir("skew_sync");

        let db_a = DbState::open(&dir_a.join("a.db")).unwrap();
        let db_b = DbState::open(&dir_b.join("b.db")).unwrap();

        let acc_a = db_a
            .add_account(
                "Antigravity".to_string(),
                "antigravity".to_string(),
                "manual".to_string(),
                None,
                "#8B5CF6".to_string(),
            )
            .unwrap();
        let acc_b = db_b
            .add_account(
                "Antigravity".to_string(),
                "antigravity".to_string(),
                "manual".to_string(),
                None,
                "#8B5CF6".to_string(),
            )
            .unwrap();

        let base_reset = Utc::now().timestamp() + 7200;
        let newer_reset = base_reset + 18000;

        // Machine A already has a newer cycle with 65% used
        db_a.insert_synced_snapshot(
            &acc_a.id,
            &(Utc::now() - ChronoDuration::minutes(5)).to_rfc3339(),
            "5h",
            65.0,
            newer_reset,
            Some("pro"),
            "manual",
        )
        .unwrap();

        // Machine B has an older cycle (even if its PC clock was 10 minutes fast) with 15% used
        db_b.insert_synced_snapshot(
            &acc_b.id,
            &(Utc::now() + ChronoDuration::minutes(10)).to_rfc3339(),
            "5h",
            15.0,
            base_reset,
            Some("pro"),
            "manual",
        )
        .unwrap();

        export_to_folder(&db_b, &sync_dir).unwrap();
        let first = sync_with_folder(&db_a, &sync_dir).unwrap();
        assert_eq!(first.imported_snapshots, 1);

        // Latest status on Machine A must STILL be 65% from newer_reset
        let latest = db_a.get_latest_statuses().unwrap();
        assert_eq!(latest[0].window_5h.as_ref().unwrap().used_percent, 65.0);
        assert_eq!(latest[0].window_5h.as_ref().unwrap().resets_at, newer_reset);

        // Repeated import must be completely idempotent
        let second = sync_with_folder(&db_a, &sync_dir).unwrap();
        assert_eq!(second.imported_snapshots, 0);

        let _ = std::fs::remove_dir_all(dir_a);
        let _ = std::fs::remove_dir_all(dir_b);
        let _ = std::fs::remove_dir_all(sync_dir);
    }

    #[test]
    fn syncs_multiple_codex_accounts_sharing_same_codex_folder_without_collision() {
        let dir_a = temp_dir("multi_a");
        let dir_b = temp_dir("multi_b");
        let sync_dir = temp_dir("multi_sync");

        let db_a = DbState::open(&dir_a.join("a.db")).unwrap();
        let db_b = DbState::open(&dir_b.join("b.db")).unwrap();

        let now = Utc::now().timestamp();
        let anchor_1 = now + 250_000;
        let anchor_2 = now + 450_000;
        let now_iso = Utc::now().to_rfc3339();

        let acc_a1 = db_a
            .add_account(
                "nvhoang011199@gmail.com".to_string(),
                "codex".to_string(),
                "codex_home".to_string(),
                Some(r"C:\Users\PC1\.codex".to_string()),
                "#6366F1".to_string(),
            )
            .unwrap();
        db_a.set_account_identity(&acc_a1.id, Some(anchor_1), Some("plus".to_string()), None)
            .unwrap();

        let acc_a2 = db_a
            .add_account(
                "Patrick Wright".to_string(),
                "codex".to_string(),
                "codex_home".to_string(),
                Some(r"C:\Users\PC1\.codex".to_string()),
                "#0EA5E9".to_string(),
            )
            .unwrap();
        db_a.set_account_identity(&acc_a2.id, Some(anchor_2), Some("plus".to_string()), None)
            .unwrap();

        db_a.insert_parsed_snapshots(
            &acc_a1.id,
            "r1.jsonl",
            &[ParsedRateLimits {
                captured_at: now_iso.clone(),
                plan_type: Some("plus".to_string()),
                windows: vec![ParsedRateWindow {
                    window: "weekly".to_string(),
                    used_percent: 14.0,
                    window_minutes: Some(10080),
                    resets_at: anchor_1,
                }],
            }],
        )
        .unwrap();
        db_a.insert_parsed_snapshots(
            &acc_a2.id,
            "r2.jsonl",
            &[ParsedRateLimits {
                captured_at: now_iso,
                plan_type: Some("plus".to_string()),
                windows: vec![ParsedRateWindow {
                    window: "weekly".to_string(),
                    used_percent: 2.0,
                    window_minutes: Some(10080),
                    resets_at: anchor_2,
                }],
            }],
        )
        .unwrap();

        // PC B already has acc1 under a different label and folder path, matching by weekly_anchor
        let acc_b1 = db_b
            .add_account(
                "Tai khoan 1 o nha".to_string(),
                "codex".to_string(),
                "codex_home".to_string(),
                Some(r"D:\Home\.codex".to_string()),
                "#6366F1".to_string(),
            )
            .unwrap();
        db_b.set_account_identity(&acc_b1.id, Some(anchor_1), Some("plus".to_string()), None)
            .unwrap();

        export_to_folder(&db_a, &sync_dir).unwrap();
        let res = sync_with_folder(&db_b, &sync_dir).unwrap();
        assert_eq!(res.imported_accounts, 1);
        assert_eq!(res.imported_snapshots, 2);

        let statuses_b = db_b.get_latest_statuses().unwrap();
        assert_eq!(statuses_b.len(), 2);
        let st1 = statuses_b
            .iter()
            .find(|s| s.account.id == acc_b1.id)
            .unwrap();
        assert_eq!(st1.window_weekly.as_ref().unwrap().used_percent, 14.0);
        let st2 = statuses_b
            .iter()
            .find(|s| s.account.id != acc_b1.id)
            .unwrap();
        assert_eq!(st2.account.label, "Patrick Wright");
        assert_eq!(st2.window_weekly.as_ref().unwrap().used_percent, 2.0);

        let _ = std::fs::remove_dir_all(dir_a);
        let _ = std::fs::remove_dir_all(dir_b);
        let _ = std::fs::remove_dir_all(sync_dir);
    }
}
