use crate::db::{Account, AccountStatus, AppSettings, DbState, SnapshotRecord};
use crate::watcher::{evaluate_alerts_and_tray, scan_account_logs, scan_all_accounts};
use serde::Deserialize;
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter, State};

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
    let acc = db.add_account(
        input.label,
        input.provider,
        input.source,
        input.path,
        input.color,
    )?;
    let _ = scan_account_logs(&db, &acc);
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
    let _ = scan_account_logs(&db, &acc);
    evaluate_alerts_and_tray(&app, &db);
    let _ = app.emit("snapshots-updated", ());
    Ok(acc)
}

#[tauri::command]
pub fn delete_account(app: AppHandle, db: State<DbState>, id: String) -> Result<(), String> {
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
    db.save_settings(&settings)?;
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
    let count = scan_account_logs(&db, &acc)?;
    evaluate_alerts_and_tray(&app, &db);
    let _ = app.emit("snapshots-updated", ());
    Ok(count)
}

#[tauri::command]
pub fn rescan_all(app: AppHandle, db: State<DbState>) -> Result<usize, String> {
    let count = scan_all_accounts(&db)?;
    evaluate_alerts_and_tray(&app, &db);
    let _ = app.emit("snapshots-updated", ());
    Ok(count)
}

fn normalize_path_key(path: &Path) -> String {
    let raw = path.to_string_lossy().to_string();
    #[cfg(target_os = "windows")]
    {
        raw.trim_end_matches(['\\', '/']).to_lowercase()
    }
    #[cfg(not(target_os = "windows"))]
    {
        raw.trim_end_matches('/').to_string()
    }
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

    let candidates = collect_codex_home_candidates();
    let mut added = Vec::new();
    let mut color_idx = existing.len();

    for dir in candidates {
        let key = normalize_path_key(&dir);
        if existing_paths.contains(&key) {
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
        let _ = scan_account_logs(db, &acc);
        existing_paths.insert(key);
        added.push(acc);
    }

    Ok(added)
}

#[tauri::command]
pub fn auto_discover_codex_accounts(
    app: AppHandle,
    db: State<DbState>,
) -> Result<Vec<Account>, String> {
    let added = discover_and_register_codex_accounts(&db)?;
    if !added.is_empty() {
        evaluate_alerts_and_tray(&app, &db);
        let _ = app.emit("snapshots-updated", ());
    }
    Ok(added)
}
