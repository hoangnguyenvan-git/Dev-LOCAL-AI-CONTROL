use crate::db::{Account, AccountStatus, AppSettings, DbState, SnapshotRecord};
use crate::watcher::{evaluate_alerts_and_tray, scan_account_logs, scan_all_accounts};
use serde::Deserialize;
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
