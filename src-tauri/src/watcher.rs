use crate::codex_parser::read_jsonl_incremental;
use crate::db::{Account, AccountStatus, AppSettings, DbState, SnapshotRecord};
use crate::sync;
use chrono::Utc;
use notify::{Config, Event, RecommendedWatcher, RecursiveMode, Watcher};
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::mpsc;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_notification::NotificationExt;

fn collect_jsonl_files(dir: &Path, out: &mut Vec<PathBuf>) {
    let entries = match std::fs::read_dir(dir) {
        Ok(e) => e,
        Err(_) => return,
    };

    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            collect_jsonl_files(&path, out);
        } else if path.extension().and_then(|e| e.to_str()) == Some("jsonl") {
            out.push(path);
        }
    }
}

/// Scans `<CODEX_HOME>/sessions/**/*.jsonl` read-only using stored byte offsets.
/// Never touches `auth.json` or any credential files.
pub fn scan_account_logs(db: &DbState, account: &Account) -> Result<usize, String> {
    if account.provider != "codex" || account.source != "codex_home" {
        return Ok(0);
    }

    let Some(base_path) = account.path.as_deref() else {
        return Ok(0);
    };

    let sessions_dir = Path::new(base_path).join("sessions");
    if !sessions_dir.exists() || !sessions_dir.is_dir() {
        return Ok(0);
    }

    let mut files = Vec::new();
    collect_jsonl_files(&sessions_dir, &mut files);
    files.sort();

    let mut total_inserted = 0usize;
    for file_path in files {
        let key = file_path.to_string_lossy().to_string();
        let start_offset = db.get_file_offset(&key)?;
        match read_jsonl_incremental(&file_path, start_offset) {
            Ok((next_offset, parsed)) => {
                if !parsed.is_empty() {
                    let count = db.insert_parsed_snapshots(&account.id, &key, &parsed)?;
                    total_inserted += count;
                }
                if next_offset != start_offset {
                    db.set_file_offset(&key, next_offset)?;
                }
            }
            Err(_) => continue,
        }
    }

    Ok(total_inserted)
}

pub fn scan_all_accounts(db: &DbState) -> Result<usize, String> {
    let accounts = db.list_accounts()?;
    let mut total = 0usize;
    for acc in accounts {
        total += scan_account_logs(db, &acc)?;
    }
    Ok(total)
}

fn check_window_alerts(
    app: &AppHandle,
    db: &DbState,
    account: &Account,
    snap: &SnapshotRecord,
    settings: &AppSettings,
    now_unix: i64,
) {
    let window_label = if snap.window == "5h" { "5 giờ" } else { "Tuần" };

    if now_unix >= snap.resets_at {
        if settings.notify_on_reset {
            if let Ok(true) =
                db.mark_alert_if_new(&account.id, &snap.window, snap.resets_at, "reset")
            {
                let _ = app
                    .notification()
                    .builder()
                    .title(format!("Quota Pulse — {} đã reset", account.label))
                    .body(format!("Cửa sổ {} đã làm mới quota.", window_label))
                    .show();
            }
        }
        return;
    }

    if snap.used_percent >= settings.notify_threshold_2 {
        if let Ok(true) =
            db.mark_alert_if_new(&account.id, &snap.window, snap.resets_at, "crit")
        {
            let _ = app
                .notification()
                .builder()
                .title(format!(
                    "Cảnh báo quota {}: {:.0}%",
                    account.label, snap.used_percent
                ))
                .body(format!(
                    "Cửa sổ {} đã chạm ngưỡng {:.0}%.",
                    window_label, settings.notify_threshold_2
                ))
                .show();
        }
    } else if snap.used_percent >= settings.notify_threshold_1 {
        if let Ok(true) =
            db.mark_alert_if_new(&account.id, &snap.window, snap.resets_at, "warn")
        {
            let _ = app
                .notification()
                .builder()
                .title(format!(
                    "Sắp chạm hạn mức {}: {:.0}%",
                    account.label, snap.used_percent
                ))
                .body(format!(
                    "Cửa sổ {} đã dùng vượt {:.0}%.",
                    window_label, settings.notify_threshold_1
                ))
                .show();
        }
    }
}

pub fn evaluate_alerts_and_tray(app: &AppHandle, db: &DbState) {
    let settings = db.get_settings().unwrap_or_default();
    let statuses = match db.get_latest_statuses() {
        Ok(s) => s,
        Err(_) => return,
    };

    let now_unix = Utc::now().timestamp();
    for st in &statuses {
        if let Some(ref w5) = st.window_5h {
            check_window_alerts(app, db, &st.account, w5, &settings, now_unix);
        }
        if let Some(ref ww) = st.window_weekly {
            check_window_alerts(app, db, &st.account, ww, &settings, now_unix);
        }
    }

    if let Some(tray) = app.tray_by_id("main-tray") {
        let tooltip = build_tray_tooltip(&statuses, now_unix);
        let _ = tray.set_tooltip(Some(tooltip));
    }
}

fn effective_used(snap: Option<&SnapshotRecord>, now_unix: i64) -> Option<f64> {
    snap.map(|s| {
        if now_unix >= s.resets_at {
            0.0
        } else {
            s.used_percent
        }
    })
}

fn build_tray_tooltip(statuses: &[AccountStatus], now_unix: i64) -> String {
    if statuses.is_empty() {
        return "Quota Pulse — Chưa có tài khoản".to_string();
    }
    let lines: Vec<String> = statuses
        .iter()
        .take(5)
        .map(|s| {
            let u5 = effective_used(s.window_5h.as_ref(), now_unix)
                .map(|v| format!("{v:.0}%"))
                .unwrap_or_else(|| "--".to_string());
            let uw = effective_used(s.window_weekly.as_ref(), now_unix)
                .map(|v| format!("{v:.0}%"))
                .unwrap_or_else(|| "--".to_string());
            format!("{}: 5h {} | Tuần {}", s.account.label, u5, uw)
        })
        .collect();
    format!("Quota Pulse\n{}", lines.join("\n"))
}

fn sync_watched_dirs(
    watcher: &mut RecommendedWatcher,
    currently_watched: &mut HashSet<PathBuf>,
    accounts: &[Account],
    sync_folder: Option<&str>,
) {
    let mut desired: HashSet<PathBuf> = accounts
        .iter()
        .filter(|a| a.provider == "codex" && a.source == "codex_home")
        .filter_map(|a| a.path.as_deref())
        .map(|p| Path::new(p).join("sessions"))
        .filter(|p| p.exists() && p.is_dir())
        .collect();

    if let Some(dir) = sync_folder.map(str::trim).filter(|s| !s.is_empty()) {
        let p = PathBuf::from(dir);
        if p.exists() && p.is_dir() {
            desired.insert(p);
        }
    }

    for removed in currently_watched.difference(&desired).cloned().collect::<Vec<_>>() {
        let _ = watcher.unwatch(&removed);
        currently_watched.remove(&removed);
    }

    for added in desired.difference(currently_watched).cloned().collect::<Vec<_>>() {
        if watcher.watch(&added, RecursiveMode::Recursive).is_ok() {
            currently_watched.insert(added);
        }
    }
}

pub fn spawn_background_watcher(app: AppHandle) {
    std::thread::spawn(move || {
        let (tx, rx) = mpsc::channel::<notify::Result<Event>>();
        let mut watcher = match RecommendedWatcher::new(
            move |res| {
                let _ = tx.send(res);
            },
            Config::default(),
        ) {
            Ok(w) => w,
            Err(_) => return,
        };

        let mut watched_dirs: HashSet<PathBuf> = HashSet::new();

        {
            let db = app.state::<DbState>();
            let settings = db.get_settings().unwrap_or_default();
            if let Ok(accounts) = db.list_accounts() {
                sync_watched_dirs(
                    &mut watcher,
                    &mut watched_dirs,
                    &accounts,
                    settings.sync_folder_path.as_deref(),
                );
            }
            let _ = scan_all_accounts(&db);
            if let Some(dir) = settings.sync_folder_path.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
                let _ = sync::sync_with_folder(&db, Path::new(dir));
            }
            evaluate_alerts_and_tray(&app, &db);
        }

        let my_node_prefix = db_id_prefix(&app);

        loop {
            let settings = {
                let db = app.state::<DbState>();
                db.get_settings().unwrap_or_default()
            };
            let poll_secs = settings.poll_interval_secs.clamp(5, 300);

            let is_relevant_event = |ev: &Event| -> bool {
                ev.paths.iter().any(|p| {
                    let name = p.file_name().and_then(|n| n.to_str()).unwrap_or("");
                    if let Some(ref own_prefix) = my_node_prefix {
                        if name.starts_with(own_prefix) {
                            return false;
                        }
                    }
                    !name.ends_with(".tmp")
                })
            };

            let got_fs_event = match rx.recv_timeout(Duration::from_secs(poll_secs)) {
                Ok(Ok(ev)) => {
                    let mut relevant = is_relevant_event(&ev);
                    // Drain burst of file events briefly before scanning once.
                    while let Ok(next_res) = rx.recv_timeout(Duration::from_millis(250)) {
                        if let Ok(next_ev) = next_res {
                            if is_relevant_event(&next_ev) {
                                relevant = true;
                            }
                        }
                    }
                    relevant
                }
                _ => false,
            };

            let db = app.state::<DbState>();
            let latest_settings = db.get_settings().unwrap_or(settings);
            if let Ok(accounts) = db.list_accounts() {
                sync_watched_dirs(
                    &mut watcher,
                    &mut watched_dirs,
                    &accounts,
                    latest_settings.sync_folder_path.as_deref(),
                );
            }

            let inserted = scan_all_accounts(&db).unwrap_or(0);
            let mut imported = 0usize;
            if let Some(dir) = latest_settings
                .sync_folder_path
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
            {
                let sync_path = Path::new(dir);
                if let Ok((snaps, _, _)) = sync::import_from_folder(&db, sync_path) {
                    imported = snaps;
                }
                if inserted > 0 {
                    let _ = sync::export_to_folder(&db, sync_path);
                }
            }

            evaluate_alerts_and_tray(&app, &db);

            if inserted > 0 || imported > 0 || got_fs_event {
                let _ = app.emit("snapshots-updated", ());
            }
        }
    });
}

fn db_id_prefix(app: &AppHandle) -> Option<String> {
    let db = app.state::<DbState>();
    let id = db.get_or_create_machine_id().ok()?;
    let safe: String = id
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect();
    Some(format!("quota_pulse_node_{safe}"))
}
