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
    #[serde(default)]
    pub codex_account_id: Option<String>,
    #[serde(default)]
    pub auto_label: bool,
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
                if let Some(ref cid) = account.codex_account_id {
                    return format!("codex:id:{cid}");
                }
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

fn has_codex_id_conflict(local: Option<&str>, remote: Option<&str>) -> bool {
    match (local, remote) {
        (Some(l), Some(r)) => l != r,
        _ => false,
    }
}

fn apply_matched_updates(
    db: &DbState,
    local_accounts: &mut [Account],
    idx: usize,
    remote_acc: &SyncAccountInfo,
) {
    if local_accounts[idx].codex_account_id.is_none() {
        if let Some(ref cid) = remote_acc.codex_account_id {
            let taken = local_accounts
                .iter()
                .enumerate()
                .any(|(i, a)| i != idx && a.codex_account_id.as_deref() == Some(cid.as_str()));
            if !taken {
                let _ = db.set_account_identity(
                    &local_accounts[idx].id,
                    None,
                    None,
                    None,
                    Some(cid.clone()),
                );
                local_accounts[idx].codex_account_id = Some(cid.clone());
            }
        }
    }

    if let Some(ra) = remote_acc.weekly_anchor {
        let should_advance = local_accounts[idx]
            .weekly_anchor
            .map(|la| ra > la + ANCHOR_TOLERANCE_SECS)
            .unwrap_or(true);
        if should_advance {
            let _ = db.set_account_identity(
                &local_accounts[idx].id,
                Some(ra),
                None,
                None,
                None,
            );
            local_accounts[idx].weekly_anchor = Some(ra);
        }
    }

    if local_accounts[idx].auto_label
        && !remote_acc.auto_label
        && !remote_acc.label.trim().is_empty()
    {
        let _ = db.set_label(&local_accounts[idx].id, &remote_acc.label);
        let _ = db.set_auto_label(&local_accounts[idx].id, false);
        local_accounts[idx].label = remote_acc.label.clone();
        local_accounts[idx].auto_label = false;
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
        if acc.provider == "codex" && acc.auto_label && acc.codex_account_id.is_none() {
            continue;
        }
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
            codex_account_id: acc.codex_account_id.clone(),
            auto_label: acc.auto_label,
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

        // 1. Match by permanent codex_account_id first (works across weekly rollovers and different machines)
        let mut matched_idx: Option<usize> = None;
        if remote_acc.provider == "codex" {
            if let Some(ref rcid) = remote_acc.codex_account_id {
                matched_idx = local_accounts.iter().position(|acc| {
                    acc.provider == "codex"
                        && acc.codex_account_id.as_deref() == Some(rcid.as_str())
                });
            }
        }

        // 2. Match by unexpired codex weekly_anchor across machines (when codex_account_id does not conflict)
        if matched_idx.is_none() && remote_acc.provider == "codex" {
            if let Some(ra) = remote_acc.weekly_anchor.filter(|&a| a > now_unix) {
                matched_idx = local_accounts.iter().position(|acc| {
                    acc.provider == "codex"
                        && acc
                            .weekly_anchor
                            .map(|la| (la - ra).abs() <= ANCHOR_TOLERANCE_SECS)
                            .unwrap_or(false)
                        && !has_codex_id_conflict(
                            acc.codex_account_id.as_deref(),
                            remote_acc.codex_account_id.as_deref(),
                        )
                });
            }
        }

        // 3. Match by sync_key if there is no conflicting codex_account_id or unexpired weekly_anchor
        if matched_idx.is_none() {
            if let Some(&idx) = by_sync_key.get(&remote_acc.sync_key) {
                let local_acc = &local_accounts[idx];
                if !has_codex_id_conflict(
                    local_acc.codex_account_id.as_deref(),
                    remote_acc.codex_account_id.as_deref(),
                ) && !has_anchor_conflict(
                    local_acc.weekly_anchor,
                    remote_acc.weekly_anchor,
                    now_unix,
                ) {
                    matched_idx = Some(idx);
                }
            }
        }

        // 4. Match by (provider, normalized label) if there is no conflict
        let label_key = (
            remote_acc.provider.clone(),
            normalize_label(&remote_acc.label),
        );
        if matched_idx.is_none() {
            if let Some(&idx) = by_provider_label.get(&label_key) {
                let local_acc = &local_accounts[idx];
                if !has_codex_id_conflict(
                    local_acc.codex_account_id.as_deref(),
                    remote_acc.codex_account_id.as_deref(),
                ) && !has_anchor_conflict(
                    local_acc.weekly_anchor,
                    remote_acc.weekly_anchor,
                    now_unix,
                ) {
                    matched_idx = Some(idx);
                }
            }
        }

        if let Some(idx) = matched_idx {
            apply_matched_updates(db, &mut local_accounts, idx, remote_acc);
            remote_to_local_id.insert(
                remote_acc.sync_key.clone(),
                local_accounts[idx].id.clone(),
            );
            continue;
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
        let cid_to_set = remote_acc.codex_account_id.clone().filter(|cid| {
            !local_accounts
                .iter()
                .any(|a| a.codex_account_id.as_deref() == Some(cid.as_str()))
        });
        if remote_acc.weekly_anchor.is_some() || cid_to_set.is_some() {
            let _ = db.set_account_identity(
                &created.id,
                remote_acc.weekly_anchor,
                None,
                None,
                cid_to_set.clone(),
            );
            created.weekly_anchor = remote_acc.weekly_anchor;
            created.codex_account_id = cid_to_set;
        }
        if remote_acc.auto_label {
            let _ = db.set_auto_label(&created.id, true);
            created.auto_label = true;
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
    if imported_snapshots > 0 || imported_accounts > 0 {
        let _ = crate::watcher::merge_orphan_auto_accounts(db);
    }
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
        db_a.set_account_identity(&acc_a1.id, Some(anchor_1), Some("plus".to_string()), None, None)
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
        db_a.set_account_identity(&acc_a2.id, Some(anchor_2), Some("plus".to_string()), None, None)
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
        db_b.set_account_identity(&acc_b1.id, Some(anchor_1), Some("plus".to_string()), None, None)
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

    #[test]
    fn syncs_by_codex_account_id_across_rollover_and_propagates_custom_label() {
        let dir_a = temp_dir("cid_sync_a");
        let dir_b = temp_dir("cid_sync_b");
        let sync_dir = temp_dir("cid_sync_shared");

        let db_a = DbState::open(&dir_a.join("a.db")).unwrap();
        let db_b = DbState::open(&dir_b.join("b.db")).unwrap();

        let now = Utc::now().timestamp();
        let old_anchor = now - 3600; // expired on PC B
        let new_anchor = now + 550_000; // rolled over to next week on PC A
        let now_iso = Utc::now().to_rfc3339();

        let acc_a = db_a
            .add_account(
                "gamerjaquely.n@gmail.com".to_string(),
                "codex".to_string(),
                "codex_home".to_string(),
                Some(r"C:\Users\Home\.codex".to_string()),
                "#0EA5E9".to_string(),
            )
            .unwrap();
        db_a.set_account_identity(
            &acc_a.id,
            Some(new_anchor),
            Some("plus".to_string()),
            None,
            Some("cid-gamma".to_string()),
        )
        .unwrap();
        db_a.insert_parsed_snapshots(
            &acc_a.id,
            "r1.jsonl",
            &[ParsedRateLimits {
                captured_at: now_iso,
                plan_type: Some("plus".to_string()),
                windows: vec![ParsedRateWindow {
                    window: "weekly".to_string(),
                    used_percent: 18.0,
                    window_minutes: Some(10080),
                    resets_at: new_anchor,
                }],
            }],
        )
        .unwrap();

        // PC B still has an auto-labeled card from last week with the same codex_account_id
        let acc_b = db_b
            .add_account(
                "Codex PLUS #2 · reset T6 11:26".to_string(),
                "codex".to_string(),
                "codex_home".to_string(),
                Some(r"D:\Office\.codex".to_string()),
                "#0EA5E9".to_string(),
            )
            .unwrap();
        db_b.set_auto_label(&acc_b.id, true).unwrap();
        db_b.set_account_identity(
            &acc_b.id,
            Some(old_anchor),
            Some("plus".to_string()),
            None,
            Some("cid-gamma".to_string()),
        )
        .unwrap();

        export_to_folder(&db_a, &sync_dir).unwrap();
        let res = sync_with_folder(&db_b, &sync_dir).unwrap();
        assert_eq!(res.imported_accounts, 0);
        assert_eq!(res.imported_snapshots, 1);

        let statuses_b = db_b.get_latest_statuses().unwrap();
        assert_eq!(statuses_b.len(), 1);
        assert_eq!(statuses_b[0].account.label, "gamerjaquely.n@gmail.com");
        assert!(!statuses_b[0].account.auto_label);
        assert_eq!(statuses_b[0].window_weekly.as_ref().unwrap().used_percent, 18.0);

        let _ = std::fs::remove_dir_all(dir_a);
        let _ = std::fs::remove_dir_all(dir_b);
        let _ = std::fs::remove_dir_all(sync_dir);
    }

    #[test]
    fn synced_account_with_null_path_binds_to_local_codex_home_without_duplicate() {
        let dir_home = temp_dir("pc_home");
        let dir_office = temp_dir("pc_office");
        let sync_dir = temp_dir("null_path_sync");
        let office_codex = temp_dir("office_codex_home");
        let sessions_sub = office_codex.join("sessions").join("2026").join("11").join("28");
        std::fs::create_dir_all(&sessions_sub).unwrap();

        let db_home = DbState::open(&dir_home.join("home.db")).unwrap();
        let db_office = DbState::open(&dir_office.join("office.db")).unwrap();

        let now = Utc::now().timestamp();
        let anchor = now + 500_000;
        let now_iso = Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true);

        let acc_home = db_home
            .add_account(
                "gamerjaquely.n@gmail.com".to_string(),
                "codex".to_string(),
                "codex_home".to_string(),
                Some(r"C:\Users\Home\.codex".to_string()),
                "#0EA5E9".to_string(),
            )
            .unwrap();
        db_home
            .set_account_identity(
                &acc_home.id,
                Some(anchor),
                Some("plus".to_string()),
                None,
                Some("cid-office-test".to_string()),
            )
            .unwrap();
        db_home
            .insert_parsed_snapshots(
                &acc_home.id,
                "home.jsonl",
                &[ParsedRateLimits {
                    captured_at: now_iso.clone(),
                    plan_type: Some("plus".to_string()),
                    windows: vec![ParsedRateWindow {
                        window: "weekly".to_string(),
                        used_percent: 5.0,
                        window_minutes: Some(10080),
                        resets_at: anchor,
                    }],
                }],
            )
            .unwrap();

        export_to_folder(&db_home, &sync_dir).unwrap();
        let sync_res = sync_with_folder(&db_office, &sync_dir).unwrap();
        assert_eq!(sync_res.imported_accounts, 1);
        assert!(db_office.list_accounts().unwrap()[0].path.is_none());

        // Now simulate user logging into that same account on Office PC and generating a local session JSONL
        let session_file = sessions_sub.join("rollout-test.jsonl");
        let line1 = serde_json::json!({
            "timestamp": now_iso,
            "type": "session_meta",
            "payload": { "creator_account_id": "cid-office-test" }
        });
        let later_iso = (Utc::now() + ChronoDuration::seconds(10))
            .to_rfc3339_opts(SecondsFormat::Millis, true);
        let line2 = serde_json::json!({
            "timestamp": later_iso,
            "payload": {
                "type": "token_count",
                "rate_limits": {
                    "primary": { "used_percent": 15.0, "window_minutes": 300, "resets_at": now + 18000 },
                    "secondary": { "used_percent": 9.0, "window_minutes": 10080, "resets_at": anchor },
                    "plan_type": "plus"
                }
            }
        });
        std::fs::write(&session_file, format!("{line1}\n{line2}\n")).unwrap();

        let outcome = crate::watcher::scan_codex_home(
            &db_office,
            &office_codex.to_string_lossy(),
        )
        .unwrap();
        assert!(outcome.new_accounts.is_empty());
        assert_eq!(outcome.inserted, 2);

        let office_accounts = db_office.list_accounts().unwrap();
        assert_eq!(office_accounts.len(), 1);
        assert_eq!(office_accounts[0].label, "gamerjaquely.n@gmail.com");
        assert_eq!(
            office_accounts[0].path.as_deref(),
            Some(office_codex.to_string_lossy().as_ref())
        );

        let _ = std::fs::remove_dir_all(dir_home);
        let _ = std::fs::remove_dir_all(dir_office);
        let _ = std::fs::remove_dir_all(sync_dir);
        let _ = std::fs::remove_dir_all(office_codex);
    }

    #[test]
    fn matched_codex_account_id_advances_weekly_anchor_from_peer() {
        let dir_home = temp_dir("adv_home");
        let dir_office = temp_dir("adv_office");
        let sync_dir = temp_dir("adv_sync");
        let db_home = DbState::open(&dir_home.join("test.db")).unwrap();
        let db_office = DbState::open(&dir_office.join("test.db")).unwrap();

        let now = Utc::now().timestamp();
        let old_anchor = now + 200_000;
        let new_anchor = now + 604_800;

        let acc_home = db_home
            .add_account(
                "Anhduyy1212@gmail.com".to_string(),
                "codex".to_string(),
                "codex_home".to_string(),
                Some(r"C:\Users\home\.codex".to_string()),
                "#F59E0B".to_string(),
            )
            .unwrap();
        db_home
            .set_account_identity(
                &acc_home.id,
                Some(new_anchor),
                Some("plus".to_string()),
                None,
                Some("cid-adv".to_string()),
            )
            .unwrap();

        let acc_office = db_office
            .add_account(
                "Anhduyy1212@gmail.com".to_string(),
                "codex".to_string(),
                "codex_home".to_string(),
                Some(r"C:\Users\office\.codex".to_string()),
                "#F59E0B".to_string(),
            )
            .unwrap();
        db_office
            .set_account_identity(
                &acc_office.id,
                Some(old_anchor),
                Some("plus".to_string()),
                None,
                Some("cid-adv".to_string()),
            )
            .unwrap();

        export_to_folder(&db_home, &sync_dir).unwrap();
        sync_with_folder(&db_office, &sync_dir).unwrap();

        let updated = db_office.list_accounts().unwrap();
        assert_eq!(updated.len(), 1);
        assert_eq!(updated[0].weekly_anchor, Some(new_anchor));

        let _ = std::fs::remove_dir_all(dir_home);
        let _ = std::fs::remove_dir_all(dir_office);
        let _ = std::fs::remove_dir_all(sync_dir);
    }

    #[test]
    fn does_not_export_unconfirmed_auto_orphan_card() {
        let dir_home = temp_dir("noexp_home");
        let db_home = DbState::open(&dir_home.join("test.db")).unwrap();

        let real = db_home
            .add_account(
                "dathoangbrobim1504@gmail.com".to_string(),
                "codex".to_string(),
                "codex_home".to_string(),
                Some(r"C:\Users\home\.codex".to_string()),
                "#8B5CF6".to_string(),
            )
            .unwrap();
        db_home
            .set_account_identity(
                &real.id,
                Some(2_000_000),
                Some("plus".to_string()),
                None,
                Some("cid-real".to_string()),
            )
            .unwrap();

        let orphan = db_home
            .add_account(
                "Codex PLUS #5 · reset T4 14:19".to_string(),
                "codex".to_string(),
                "codex_home".to_string(),
                Some(r"C:\Users\home\.codex".to_string()),
                "#10B981".to_string(),
            )
            .unwrap();
        db_home.set_auto_label(&orphan.id, true).unwrap();

        let bundle = build_bundle(&db_home, false).unwrap();
        assert_eq!(bundle.accounts.len(), 1);
        assert_eq!(bundle.accounts[0].label, "dathoangbrobim1504@gmail.com");

        let _ = std::fs::remove_dir_all(dir_home);
    }
}
