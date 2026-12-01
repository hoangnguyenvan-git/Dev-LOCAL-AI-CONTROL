use crate::account_router::normalize_path_key;
use crate::db::{Account, AccountStatus, AppSettings, DbState, IgnoredAnchor, SnapshotRecord};
use crate::sync::{self, SyncResult};
use crate::watcher::{
    evaluate_alerts_and_tray, notify_new_accounts, scan_account_logs, scan_all_accounts,
};
use serde::Deserialize;
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter, State};

fn maybe_export_to_sync_folder(db: &DbState) {
    if let Ok(settings) = db.get_settings() {
        if let Some(dir) = settings.sync_folder_path.as_deref() {
            let trimmed = dir.trim();
            if !trimmed.is_empty() {
                let _ = sync::export_to_folder(db, Path::new(trimmed));
            }
        }
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountInput {
    pub label: String,
    pub provider: String,
    pub source: String,
    pub path: Option<String>,
    pub color: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManualSnapshotInput {
    pub account_id: String,
    pub used_5h: Option<f64>,
    pub resets_at_5h: Option<i64>,
    pub used_weekly: Option<f64>,
    pub resets_at_weekly: Option<i64>,
    pub plan_type: Option<String>,
}

#[tauri::command]
pub fn list_accounts(db: State<DbState>) -> Result<Vec<Account>, String> {
    db.list_accounts()
}

#[tauri::command]
pub fn add_account(
    app: AppHandle,
    db: State<DbState>,
    input: AccountInput,
) -> Result<Account, String> {
    if let Some(ref p) = input.path {
        let key = normalize_path_key(Path::new(p));
        if !key.is_empty() {
            let mut ignored_paths: Vec<String> = db.get_json_setting("ignored_codex_paths")?;
            let before = ignored_paths.len();
            ignored_paths.retain(|item| item != &key);
            if ignored_paths.len() != before {
                db.set_json_setting("ignored_codex_paths", &ignored_paths)?;
            }
        }
    }

    let acc = db.add_account(
        input.label,
        input.provider,
        input.source,
        input.path,
        input.color,
    )?;
    let outcome = scan_account_logs(&db, &acc).unwrap_or_default();
    notify_new_accounts(&app, &outcome.new_accounts);
    evaluate_alerts_and_tray(&app, &db);
    let _ = app.emit("snapshots-updated", ());
    Ok(acc)
}

#[tauri::command]
pub fn update_account(
    app: AppHandle,
    db: State<DbState>,
    id: String,
    input: AccountInput,
) -> Result<Account, String> {
    let acc = db.update_account(
        &id,
        input.label,
        input.provider,
        input.source,
        input.path,
        input.color,
    )?;
    let outcome = scan_account_logs(&db, &acc).unwrap_or_default();
    notify_new_accounts(&app, &outcome.new_accounts);
    evaluate_alerts_and_tray(&app, &db);
    let _ = app.emit("snapshots-updated", ());
    Ok(acc)
}

#[tauri::command]
pub fn delete_account(app: AppHandle, db: State<DbState>, id: String) -> Result<(), String> {
    let all_before = db.list_accounts()?;
    if let Some(target) = all_before.iter().find(|a| a.id == id) {
        if target.provider == "codex" && target.source == "codex_home" {
            if let Some(ref p) = target.path {
                let key = normalize_path_key(Path::new(p));
                if let Some(anchor) = target.weekly_anchor {
                    let mut ignored_anchors: Vec<IgnoredAnchor> =
                        db.get_json_setting("ignored_codex_anchors")?;
                    if !ignored_anchors
                        .iter()
                        .any(|ig| ig.path == key && ig.anchor == anchor)
                    {
                        ignored_anchors.push(IgnoredAnchor {
                            path: key.clone(),
                            anchor,
                        });
                        db.set_json_setting("ignored_codex_anchors", &ignored_anchors)?;
                    }
                }

                let has_sibling = all_before.iter().any(|other| {
                    other.id != id
                        && other.provider == "codex"
                        && other.source == "codex_home"
                        && other
                            .path
                            .as_deref()
                            .map(|op| normalize_path_key(Path::new(op)) == key)
                            .unwrap_or(false)
                });

                if !has_sibling {
                    let mut ignored_paths: Vec<String> =
                        db.get_json_setting("ignored_codex_paths")?;
                    if !ignored_paths.contains(&key) {
                        ignored_paths.push(key);
                        db.set_json_setting("ignored_codex_paths", &ignored_paths)?;
                    }
                }
            }
        }
    }

    db.delete_account(&id)?;
    evaluate_alerts_and_tray(&app, &db);
    let _ = app.emit("snapshots-updated", ());
    Ok(())
}

#[tauri::command]
pub fn get_latest(db: State<DbState>) -> Result<Vec<AccountStatus>, String> {
    db.get_latest_statuses()
}

#[tauri::command]
pub fn get_history(
    db: State<DbState>,
    account_id: String,
    window: Option<String>,
    limit: Option<usize>,
) -> Result<Vec<SnapshotRecord>, String> {
    db.get_history(&account_id, window.as_deref(), limit.unwrap_or(200))
}

#[tauri::command]
pub fn add_manual_snapshot(
    app: AppHandle,
    db: State<DbState>,
    input: ManualSnapshotInput,
) -> Result<(), String> {
    if let (Some(u5), Some(r5)) = (input.used_5h, input.resets_at_5h) {
        db.insert_manual_snapshot(
            &input.account_id,
            "5h",
            u5,
            r5,
            input.plan_type.clone(),
        )?;
    }
    if let (Some(uw), Some(rw)) = (input.used_weekly, input.resets_at_weekly) {
        db.insert_manual_snapshot(
            &input.account_id,
            "weekly",
            uw,
            rw,
            input.plan_type.clone(),
        )?;
    }
    maybe_export_to_sync_folder(&db);
    evaluate_alerts_and_tray(&app, &db);
    let _ = app.emit("snapshots-updated", ());
    Ok(())
}

#[tauri::command]
pub fn get_settings(db: State<DbState>) -> Result<AppSettings, String> {
    db.get_settings()
}

#[tauri::command]
pub fn set_settings(
    app: AppHandle,
    db: State<DbState>,
    settings: AppSettings,
) -> Result<(), String> {
    let cleaned = AppSettings {
        sync_folder_path: settings.sync_folder_path.and_then(|p| {
            let t = p.trim().to_string();
            if t.is_empty() { None } else { Some(t) }
        }),
        ..settings
    };
    db.save_settings(&cleaned)?;
    if let Some(ref dir) = cleaned.sync_folder_path {
        let _ = sync::sync_with_folder(&db, Path::new(dir));
    }
    evaluate_alerts_and_tray(&app, &db);
    let _ = app.emit("snapshots-updated", ());
    Ok(())
}

#[tauri::command]
pub fn rescan_account(
    app: AppHandle,
    db: State<DbState>,
    account_id: String,
) -> Result<usize, String> {
    let accounts = db.list_accounts()?;
    let acc = accounts
        .into_iter()
        .find(|a| a.id == account_id)
        .ok_or_else(|| "Account not found".to_string())?;
    let outcome = scan_account_logs(&db, &acc)?;
    notify_new_accounts(&app, &outcome.new_accounts);
    if outcome.inserted > 0 || !outcome.new_accounts.is_empty() {
        maybe_export_to_sync_folder(&db);
    }
    evaluate_alerts_and_tray(&app, &db);
    let _ = app.emit("snapshots-updated", ());
    Ok(outcome.inserted)
}

#[tauri::command]
pub fn rescan_all(app: AppHandle, db: State<DbState>) -> Result<usize, String> {
    let repaired = db.repair_mixed_accounts().unwrap_or_default();
    notify_new_accounts(&app, &repaired);
    let discovered = discover_and_register_codex_accounts(&db).unwrap_or_default();
    notify_new_accounts(&app, &discovered);
    let merged = crate::watcher::merge_orphan_auto_accounts(&db).unwrap_or(0);
    let backfilled = crate::watcher::backfill_codex_account_ids(&db).unwrap_or(0);
    let outcome = scan_all_accounts(&db)?;
    notify_new_accounts(&app, &outcome.new_accounts);
    if !repaired.is_empty() || merged > 0 || backfilled > 0 {
        maybe_export_to_sync_folder(&db);
    }
    let mut count = outcome.inserted;
    if let Ok(settings) = db.get_settings() {
        if let Some(dir) = settings.sync_folder_path.as_deref() {
            let trimmed = dir.trim();
            if !trimmed.is_empty() {
                if let Ok(res) = sync::sync_with_folder(&db, Path::new(trimmed)) {
                    count += res.imported_snapshots;
                }
            }
        }
    }
    evaluate_alerts_and_tray(&app, &db);
    let _ = app.emit("snapshots-updated", ());
    Ok(count)
}

fn collect_codex_home_candidates() -> Vec<PathBuf> {
    let mut candidates = Vec::new();
    let mut seen = HashSet::new();

    let mut push_if_valid = |dir: PathBuf| {
        if dir.is_dir() && dir.join("sessions").is_dir() {
            let key = normalize_path_key(&dir);
            if seen.insert(key) {
                candidates.push(dir);
            }
        }
    };

    if let Ok(env_home) = std::env::var("CODEX_HOME") {
        let trimmed = env_home.trim();
        if !trimmed.is_empty() {
            push_if_valid(PathBuf::from(trimmed));
        }
    }

    let user_home = std::env::var("USERPROFILE")
        .ok()
        .filter(|s| !s.trim().is_empty())
        .or_else(|| std::env::var("HOME").ok().filter(|s| !s.trim().is_empty()));

    if let Some(home) = user_home {
        let home_path = PathBuf::from(home);
        push_if_valid(home_path.join(".codex"));

        if let Ok(entries) = std::fs::read_dir(&home_path) {
            let mut extra_dirs: Vec<PathBuf> = entries
                .flatten()
                .map(|entry| entry.path())
                .filter(|path| {
                    path.is_dir()
                        && path
                            .file_name()
                            .and_then(|n| n.to_str())
                            .map(|name| name.starts_with(".codex"))
                            .unwrap_or(false)
                })
                .collect();
            extra_dirs.sort();
            for dir in extra_dirs {
                push_if_valid(dir);
            }
        }
    }

    candidates
}

fn make_codex_label(dir: &Path) -> String {
    let folder = dir
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or(".codex");
    if folder == ".codex" {
        "Codex Chính (.codex)".to_string()
    } else {
        format!("Codex ({folder})")
    }
}

/// Discovers existing local `CODEX_HOME` directories containing a `sessions/` subfolder
/// without ever reading `auth.json` or any credential files, and registers new ones.
pub fn discover_and_register_codex_accounts(db: &DbState) -> Result<Vec<Account>, String> {
    const PALETTE: [&str; 6] = [
        "#6366F1", "#0EA5E9", "#10B981", "#8B5CF6", "#F59E0B", "#EC4899",
    ];

    let existing = db.list_accounts()?;
    let mut existing_paths: HashSet<String> = existing
        .iter()
        .filter_map(|acc| acc.path.as_deref())
        .map(|p| normalize_path_key(Path::new(p)))
        .collect();
    let ignored_paths: HashSet<String> = db
        .get_json_setting::<Vec<String>>("ignored_codex_paths")?
        .into_iter()
        .collect();

    let candidates = collect_codex_home_candidates();
    let mut added_ids: HashSet<String> = HashSet::new();
    let mut color_idx = existing.len();

    for dir in candidates {
        let key = normalize_path_key(&dir);
        if existing_paths.contains(&key) || ignored_paths.contains(&key) {
            continue;
        }
        let label = make_codex_label(&dir);
        let path_str = dir.to_string_lossy().to_string();
        let color = PALETTE[color_idx % PALETTE.len()].to_string();
        color_idx += 1;

        let acc = db.add_account(
            label,
            "codex".to_string(),
            "codex_home".to_string(),
            Some(path_str),
            color,
        )?;
        db.set_auto_label(&acc.id, true)?;
        added_ids.insert(acc.id.clone());

        if let Ok(outcome) = scan_account_logs(db, &acc) {
            for split_acc in outcome.new_accounts {
                added_ids.insert(split_acc.id);
            }
        }
        existing_paths.insert(key);
    }

    if added_ids.is_empty() {
        return Ok(Vec::new());
    }

    Ok(db
        .list_accounts()?
        .into_iter()
        .filter(|a| added_ids.contains(&a.id))
        .collect())
}

#[tauri::command]
pub fn auto_discover_codex_accounts(
    app: AppHandle,
    db: State<DbState>,
) -> Result<Vec<Account>, String> {
    // Explicit manual trigger clears ignored paths & anchors so previously removed folders/accounts can be re-added on request
    db.set_json_setting::<Vec<String>>("ignored_codex_paths", &Vec::new())?;
    db.set_json_setting::<Vec<IgnoredAnchor>>("ignored_codex_anchors", &Vec::new())?;
    let mut added = db.repair_mixed_accounts().unwrap_or_default();
    added.extend(discover_and_register_codex_accounts(&db)?);
    let merged = crate::watcher::merge_orphan_auto_accounts(&db).unwrap_or(0);
    let _ = crate::watcher::backfill_codex_account_ids(&db);
    let scan_outcome = scan_all_accounts(&db)?;
    added.extend(scan_outcome.new_accounts);
    if !added.is_empty() || merged > 0 || scan_outcome.inserted > 0 {
        notify_new_accounts(&app, &added);
        maybe_export_to_sync_folder(&db);
        evaluate_alerts_and_tray(&app, &db);
        let _ = app.emit("snapshots-updated", ());
    }
    Ok(added)
}

#[tauri::command]
pub fn sync_now(app: AppHandle, db: State<DbState>) -> Result<SyncResult, String> {
    let settings = db.get_settings()?;
    let Some(dir) = settings
        .sync_folder_path
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    else {
        return Err("Chưa cấu hình thư mục đồng bộ trong Cài đặt.".to_string());
    };
    let result = sync::sync_with_folder(&db, Path::new(dir))?;
    evaluate_alerts_and_tray(&app, &db);
    let _ = app.emit("snapshots-updated", ());
    Ok(result)
}

#[tauri::command]
pub fn export_sync_file(db: State<DbState>, file_path: String) -> Result<usize, String> {
    sync::export_to_file(&db, Path::new(&file_path))
}

#[tauri::command]
pub fn import_sync_file(
    app: AppHandle,
    db: State<DbState>,
    file_path: String,
) -> Result<SyncResult, String> {
    let result = sync::import_from_file(&db, Path::new(&file_path))?;
    evaluate_alerts_and_tray(&app, &db);
    let _ = app.emit("snapshots-updated", ());
    Ok(result)
}
