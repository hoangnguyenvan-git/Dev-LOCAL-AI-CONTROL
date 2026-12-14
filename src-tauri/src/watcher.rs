use crate::account_router::{
    is_fresh_non_forked, make_auto_label, normalize_path_key, route_record, KnownIdentity,
    RouteDecision, ANCHOR_TOLERANCE_SECS,
};
use crate::codex_parser::{
    read_jsonl_incremental, read_session_creator_account_id, read_session_meta, ParsedRateLimits,
};
use crate::db::{Account, AccountStatus, AppSettings, DbState, IgnoredAnchor, SnapshotRecord};
use crate::sync;
use chrono::{DateTime, Utc};
use notify::{Config, Event, RecommendedWatcher, RecursiveMode, Watcher};
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::mpsc;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_notification::NotificationExt;

#[derive(Debug, Default)]
pub struct ScanOutcome {
    pub inserted: usize,
    pub new_accounts: Vec<Account>,
}

const AUTO_PALETTE: [&str; 6] = [
    "#6366F1", "#0EA5E9", "#10B981", "#8B5CF6", "#F59E0B", "#EC4899",
];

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

#[derive(Default, Clone)]
struct TouchedIdentity {
    anchor: Option<i64>,
    plan: Option<String>,
    last_captured_at: Option<String>,
    last_captured_unix: i64,
    codex_account_id: Option<String>,
}

/// Populates missing `codex_account_id` fields on existing `codex_home` accounts
/// by reading `session_meta.payload.creator_account_id` from local JSONL files whose
/// very first `weekly` snapshot belongs to that account (safe against resumed threads).
pub fn backfill_codex_account_ids(db: &DbState) -> Result<usize, String> {
    let accounts = db.list_accounts()?;
    let mut used_cids: HashSet<String> = accounts
        .iter()
        .filter_map(|a| a.codex_account_id.clone())
        .collect();
    let mut updated = 0usize;

    for acc in accounts {
        if acc.provider != "codex"
            || acc.source != "codex_home"
            || acc.codex_account_id.is_some()
        {
            continue;
        }
        let Ok(files) = db.list_distinct_source_files_for_account(&acc.id, 15) else {
            continue;
        };
        for src in files {
            let Ok(Some(first_acc_id)) = db.get_first_weekly_account_for_file(&src) else {
                continue;
            };
            if first_acc_id != acc.id {
                continue;
            }
            let Some(cid) = read_session_creator_account_id(Path::new(&src)) else {
                continue;
            };
            if used_cids.contains(&cid) {
                continue;
            }
            db.set_account_identity(&acc.id, None, None, None, Some(cid.clone()))?;
            used_cids.insert(cid);
            updated += 1;
            break;
        }
    }

    Ok(updated)
}

/// Automatically merges an auto-labeled orphan card (`auto_label = true`, `codex_account_id = None`)
/// back into its true permanent `codex_account_id` owner when one of the orphan's local session logs
/// belongs to that owner and the owner is eligible (unanchored, expired rollover, or matching anchor).
pub fn merge_orphan_auto_accounts(db: &DbState) -> Result<usize, String> {
    let accounts = db.list_accounts()?;
    let mut cid_owners: HashMap<String, Account> = HashMap::new();
    for acc in &accounts {
        if acc.provider == "codex" && acc.source == "codex_home" {
            if let Some(ref cid) = acc.codex_account_id {
                cid_owners.insert(cid.clone(), acc.clone());
            }
        }
    }

    let mut merged = 0usize;
    for orphan in &accounts {
        if orphan.provider != "codex"
            || orphan.source != "codex_home"
            || !orphan.auto_label
            || orphan.codex_account_id.is_some()
        {
            continue;
        }

        // First, if this orphan's weekly_anchor uniquely matches a real Codex owner (e.g. synced from a peer
        // after an early global reset updated the owner's anchor), merge it directly even without local JSONL logs.
        if let Some(ora) = orphan.weekly_anchor {
            let matching_owners: Vec<&Account> = accounts
                .iter()
                .filter(|acc| {
                    acc.id != orphan.id
                        && acc.provider == "codex"
                        && acc.source == "codex_home"
                        && (!acc.auto_label || acc.codex_account_id.is_some())
                        && acc
                            .weekly_anchor
                            .map(|oa| (oa - ora).abs() <= ANCHOR_TOLERANCE_SECS)
                            .unwrap_or(false)
                })
                .collect();
            if matching_owners.len() == 1 {
                db.merge_account_into(&orphan.id, &matching_owners[0].id)?;
                merged += 1;
                continue;
            }
        }

        if cid_owners.is_empty() {
            continue;
        }
        let Ok(files) = db.list_distinct_source_files_for_account(&orphan.id, 25) else {
            continue;
        };
        for src in files {
            let Ok(Some((first_acc_id, first_captured_at))) =
                db.get_first_weekly_snapshot_for_file(&src)
            else {
                continue;
            };
            if first_acc_id != orphan.id {
                continue;
            }
            let Some(meta) = read_session_meta(Path::new(&src)) else {
                continue;
            };
            let cid = meta.creator_account_id;
            let Some(owner) = cid_owners.get(&cid).cloned() else {
                continue;
            };
            if owner.id == orphan.id {
                continue;
            }

            let is_fresh = DateTime::parse_from_rfc3339(&first_captured_at)
                .map(|dt| is_fresh_non_forked(meta.created_unix, meta.is_forked, dt.timestamp()))
                .unwrap_or(false);

            let owner_eligible = is_fresh
                || match (owner.weekly_anchor, orphan.weekly_anchor) {
                    (None, _) => true,
                    (Some(oa), Some(ora)) if (oa - ora).abs() <= ANCHOR_TOLERANCE_SECS => true,
                    _ => false,
                };

            if owner_eligible {
                db.merge_account_into(&orphan.id, &owner.id)?;
                if let Some(entry) = cid_owners.get_mut(&cid) {
                    if let Some(ora) = orphan.weekly_anchor {
                        if entry.weekly_anchor.map(|oa| ora > oa).unwrap_or(true) {
                            entry.weekly_anchor = Some(ora);
                        }
                    }
                }
                merged += 1;
                break;
            }
        }
    }

    Ok(merged)
}

/// Scans `<CODEX_HOME>/sessions/**/*.jsonl` read-only using stored byte offsets,
/// routing records across accounts sharing the same `CODEX_HOME` and splitting
/// automatically when a distinct unexpired weekly reset anchor is observed.
/// Never touches `auth.json` or any credential files.
pub fn scan_codex_home(db: &DbState, base_path: &str) -> Result<ScanOutcome, String> {
    let sessions_dir = Path::new(base_path).join("sessions");
    if !sessions_dir.exists() || !sessions_dir.is_dir() {
        return Ok(ScanOutcome::default());
    }

    let target_key = normalize_path_key(Path::new(base_path));
    let all_accounts = db.list_accounts()?;
    let matching_accounts: Vec<&Account> = all_accounts
        .iter()
        .filter(|a| {
            a.provider == "codex"
                && a.source == "codex_home"
                && match a.path.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
                    Some(p) => normalize_path_key(Path::new(p)) == target_key,
                    None => true,
                }
        })
        .collect();

    if matching_accounts.is_empty() {
        return Ok(ScanOutcome::default());
    }

    let mut null_path_ids: HashSet<String> = matching_accounts
        .iter()
        .filter(|a| {
            a.path
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .is_none()
        })
        .map(|a| a.id.clone())
        .collect();

    let mut total_account_count = all_accounts.len();
    let mut known: Vec<KnownIdentity> = matching_accounts
        .iter()
        .map(|a| {
            let last_seen_unix = a
                .last_seen_at
                .as_deref()
                .and_then(|s| DateTime::parse_from_rfc3339(s).ok())
                .map(|dt| dt.timestamp())
                .unwrap_or(0);
            KnownIdentity {
                account_id: a.id.clone(),
                weekly_anchor: a.weekly_anchor,
                last_seen_unix,
                codex_account_id: a.codex_account_id.clone(),
            }
        })
        .collect();

    let mut active_id = known
        .iter()
        .max_by_key(|k| k.last_seen_unix)
        .map(|k| k.account_id.clone());

    let ignored_all: Vec<IgnoredAnchor> = db.get_json_setting("ignored_codex_anchors")?;
    let ignored_anchors: Vec<i64> = ignored_all
        .into_iter()
        .filter(|ig| ig.path == target_key)
        .map(|ig| ig.anchor)
        .collect();

    let mut files = Vec::new();
    collect_jsonl_files(&sessions_dir, &mut files);
    files.sort();

    let mut total_inserted = 0usize;
    let mut new_account_ids: Vec<String> = Vec::new();
    let mut touched: HashMap<String, TouchedIdentity> = HashMap::new();

    for file_path in files {
        let key = file_path.to_string_lossy().to_string();
        let start_offset = db.get_file_offset(&key)?;
        match read_jsonl_incremental(&file_path, start_offset) {
            Ok((next_offset, parsed)) => {
                if !parsed.is_empty() {
                    let session_meta = read_session_meta(&file_path);
                    let session_cid = session_meta
                        .as_ref()
                        .map(|m| m.creator_account_id.as_str());
                    let mut batches: Vec<(String, Vec<ParsedRateLimits>)> = Vec::new();

                    for rec in parsed {
                        let weekly_w = rec
                            .windows
                            .iter()
                            .find(|w| w.window == "weekly")
                            .map(|w| w.resets_at);
                        let captured_unix = DateTime::parse_from_rfc3339(&rec.captured_at)
                            .map(|dt| dt.timestamp())
                            .unwrap_or_else(|_| Utc::now().timestamp());
                        let is_fresh = session_meta
                            .as_ref()
                            .map(|m| is_fresh_non_forked(m.created_unix, m.is_forked, captured_unix))
                            .unwrap_or(false);

                        let decision = route_record(
                            &known,
                            weekly_w,
                            session_cid,
                            is_fresh,
                            captured_unix,
                            active_id.as_deref(),
                            &ignored_anchors,
                        );

                        let target_id = match decision {
                            RouteDecision::Existing {
                                account_id,
                                new_anchor,
                                bind_codex_account_id,
                            } => {
                                if null_path_ids.remove(&account_id) {
                                    db.set_account_path(&account_id, base_path)?;
                                }
                                if let Some(k) =
                                    known.iter_mut().find(|k| k.account_id == account_id)
                                {
                                    if let Some(a) = new_anchor {
                                        k.weekly_anchor = Some(a);
                                    }
                                    if let Some(ref cid) = bind_codex_account_id {
                                        k.codex_account_id = Some(cid.clone());
                                    }
                                    k.last_seen_unix = k.last_seen_unix.max(captured_unix);
                                }
                                active_id = Some(account_id.clone());

                                let entry = touched.entry(account_id.clone()).or_default();
                                if let Some(cid) = bind_codex_account_id {
                                    entry.codex_account_id = Some(cid);
                                }
                                if captured_unix >= entry.last_captured_unix {
                                    entry.last_captured_unix = captured_unix;
                                    entry.last_captured_at =
                                        Some(crate::db::normalize_utc_iso(&rec.captured_at));
                                    if let Some(a) = new_anchor {
                                        entry.anchor = Some(a);
                                    }
                                    if let Some(ref plan) = rec.plan_type {
                                        entry.plan = Some(plan.clone());
                                    }
                                } else {
                                    if entry.anchor.is_none() {
                                        entry.anchor = new_anchor;
                                    }
                                    if entry.plan.is_none() {
                                        entry.plan = rec.plan_type.clone();
                                    }
                                }

                                account_id
                            }
                            RouteDecision::NewAccount {
                                anchor,
                                codex_account_id,
                            } => {
                                let color =
                                    AUTO_PALETTE[total_account_count % AUTO_PALETTE.len()]
                                        .to_string();
                                total_account_count += 1;
                                let placeholder = make_auto_label(
                                    rec.plan_type.as_deref(),
                                    total_account_count,
                                    Some(anchor),
                                );
                                let new_acc = db.add_account(
                                    placeholder,
                                    "codex".to_string(),
                                    "codex_home".to_string(),
                                    Some(base_path.to_string()),
                                    color,
                                )?;
                                db.set_auto_label(&new_acc.id, true)?;

                                known.push(KnownIdentity {
                                    account_id: new_acc.id.clone(),
                                    weekly_anchor: Some(anchor),
                                    last_seen_unix: captured_unix,
                                    codex_account_id: codex_account_id.clone(),
                                });
                                active_id = Some(new_acc.id.clone());
                                new_account_ids.push(new_acc.id.clone());

                                let entry = touched.entry(new_acc.id.clone()).or_default();
                                entry.codex_account_id = codex_account_id;
                                if captured_unix >= entry.last_captured_unix {
                                    entry.last_captured_unix = captured_unix;
                                    entry.last_captured_at =
                                        Some(crate::db::normalize_utc_iso(&rec.captured_at));
                                    entry.anchor = Some(anchor);
                                    if let Some(ref plan) = rec.plan_type {
                                        entry.plan = Some(plan.clone());
                                    }
                                }

                                new_acc.id
                            }
                            RouteDecision::Ignore => continue,
                        };

                        if let Some((last_id, group)) = batches.last_mut() {
                            if *last_id == target_id {
                                group.push(rec);
                                continue;
                            }
                        }
                        batches.push((target_id, vec![rec]));
                    }

                    for (acct_id, group) in batches {
                        let count = db.insert_parsed_snapshots(&acct_id, &key, &group)?;
                        total_inserted += count;
                    }
                }
                if next_offset != start_offset {
                    db.set_file_offset(&key, next_offset)?;
                }
            }
            Err(_) => continue,
        }
    }

    for (acct_id, state) in &touched {
        db.set_account_identity(
            acct_id,
            state.anchor,
            state.plan.clone(),
            state.last_captured_at.clone(),
            state.codex_account_id.clone(),
        )?;
    }

    if !touched.is_empty() {
        let updated_accounts = db.list_accounts()?;
        let mut codex_ordinal = 0usize;
        for acc in &updated_accounts {
            if acc.provider == "codex" {
                codex_ordinal += 1;
                if touched.contains_key(&acc.id) && acc.auto_label {
                    let next_label = make_auto_label(
                        acc.plan_type.as_deref(),
                        codex_ordinal,
                        acc.weekly_anchor,
                    );
                    if next_label != acc.label {
                        db.set_label(&acc.id, &next_label)?;
                    }
                }
            }
        }
    }

    let new_accounts = if new_account_ids.is_empty() {
        Vec::new()
    } else {
        let new_set: HashSet<String> = new_account_ids.into_iter().collect();
        db.list_accounts()?
            .into_iter()
            .filter(|a| new_set.contains(&a.id))
            .collect()
    };

    Ok(ScanOutcome {
        inserted: total_inserted,
        new_accounts,
    })
}

pub fn scan_account_logs(db: &DbState, account: &Account) -> Result<ScanOutcome, String> {
    if account.provider != "codex" || account.source != "codex_home" {
        return Ok(ScanOutcome::default());
    }

    let Some(base_path) = account.path.as_deref() else {
        return Ok(ScanOutcome::default());
    };

    scan_codex_home(db, base_path)
}

pub fn scan_all_accounts(db: &DbState) -> Result<ScanOutcome, String> {
    let accounts = db.list_accounts()?;
    let mut seen_paths = HashSet::new();
    let mut combined = ScanOutcome::default();

    for acc in accounts {
        if acc.provider == "codex" && acc.source == "codex_home" {
            if let Some(ref p) = acc.path {
                let key = normalize_path_key(Path::new(p));
                if seen_paths.insert(key) {
                    let outcome = scan_codex_home(db, p)?;
                    combined.inserted += outcome.inserted;
                    combined.new_accounts.extend(outcome.new_accounts);
                }
            }
        }
    }
    Ok(combined)
}

pub fn notify_new_accounts(app: &AppHandle, accounts: &[Account]) {
    if accounts.is_empty() {
        return;
    }
    let labels: Vec<String> = accounts.iter().map(|a| a.label.clone()).collect();
    let _ = app
        .notification()
        .builder()
        .title("Quota Pulse — Phát hiện tài khoản Codex mới")
        .body(labels.join(", "))
        .show();
    let _ = app.emit("accounts-auto-added", labels);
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
            let discovered = crate::commands::discover_and_register_codex_accounts(&db)
                .unwrap_or_default();
            notify_new_accounts(&app, &discovered);
            let startup_merged = merge_orphan_auto_accounts(&db).unwrap_or(0);
            let _ = backfill_codex_account_ids(&db);

            let settings = db.get_settings().unwrap_or_default();
            if let Ok(accounts) = db.list_accounts() {
                sync_watched_dirs(
                    &mut watcher,
                    &mut watched_dirs,
                    &accounts,
                    settings.sync_folder_path.as_deref(),
                );
            }
            let outcome = scan_all_accounts(&db).unwrap_or_default();
            notify_new_accounts(&app, &outcome.new_accounts);
            let post_scan_merged = if outcome.inserted > 0 {
                merge_orphan_auto_accounts(&db).unwrap_or(0)
            } else {
                0
            };
            let mut synced_imports = 0usize;
            let mut post_sync_merged = 0usize;
            if let Some(dir) = settings
                .sync_folder_path
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
            {
                if let Ok(res) = sync::sync_with_folder(&db, Path::new(dir)) {
                    synced_imports = res.imported_snapshots + res.imported_accounts;
                    if synced_imports > 0 {
                        post_sync_merged = merge_orphan_auto_accounts(&db).unwrap_or(0);
                    }
                }
            }
            evaluate_alerts_and_tray(&app, &db);
            if outcome.inserted > 0
                || synced_imports > 0
                || startup_merged > 0
                || post_scan_merged > 0
                || post_sync_merged > 0
                || !discovered.is_empty()
                || !outcome.new_accounts.is_empty()
            {
                let _ = app.emit("snapshots-updated", ());
            }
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
            let discovered = crate::commands::discover_and_register_codex_accounts(&db)
                .unwrap_or_default();
            notify_new_accounts(&app, &discovered);

            let merged = merge_orphan_auto_accounts(&db).unwrap_or(0);
            let _ = backfill_codex_account_ids(&db);

            let latest_settings = db.get_settings().unwrap_or(settings);
            if let Ok(accounts) = db.list_accounts() {
                sync_watched_dirs(
                    &mut watcher,
                    &mut watched_dirs,
                    &accounts,
                    latest_settings.sync_folder_path.as_deref(),
                );
            }

            let outcome = scan_all_accounts(&db).unwrap_or_default();
            notify_new_accounts(&app, &outcome.new_accounts);
            let post_scan_merged = if outcome.inserted > 0 {
                merge_orphan_auto_accounts(&db).unwrap_or(0)
            } else {
                0
            };

            let mut imported = 0usize;
            let mut post_sync_merged = 0usize;
            if let Some(dir) = latest_settings
                .sync_folder_path
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
            {
                let sync_path = Path::new(dir);
                if let Ok((snaps, imp_accs, _)) = sync::import_from_folder(&db, sync_path) {
                    imported = snaps;
                    if snaps > 0 || imp_accs > 0 {
                        post_sync_merged = merge_orphan_auto_accounts(&db).unwrap_or(0);
                    }
                }
                if outcome.inserted > 0
                    || merged > 0
                    || post_scan_merged > 0
                    || post_sync_merged > 0
                    || !discovered.is_empty()
                    || !outcome.new_accounts.is_empty()
                {
                    let _ = sync::export_to_folder(&db, sync_path);
                }
            }

            evaluate_alerts_and_tray(&app, &db);

            if outcome.inserted > 0
                || imported > 0
                || merged > 0
                || post_scan_merged > 0
                || post_sync_merged > 0
                || got_fs_event
                || !discovered.is_empty()
                || !outcome.new_accounts.is_empty()
            {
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::codex_parser::{ParsedRateLimits, ParsedRateWindow};
    use chrono::SecondsFormat;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_dir(name: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("quota_pulse_watcher_test_{name}_{nanos}"));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn merges_orphan_auto_account_into_expired_codex_id_owner() {
        let dir = temp_dir("merge_orphan");
        let db = DbState::open(&dir.join("test.db")).unwrap();
        let now = Utc::now().timestamp();

        // Active unexpired account (whose thread was forked)
        let acc_active = db
            .add_account(
                "gamerjaquely.n@gmail.com".to_string(),
                "codex".to_string(),
                "codex_home".to_string(),
                Some(r"C:\Users\demo\.codex".to_string()),
                "#0EA5E9".to_string(),
            )
            .unwrap();
        db.set_account_identity(
            &acc_active.id,
            Some(now + 300_000),
            Some("plus".to_string()),
            None,
            Some("cid-gamer".to_string()),
        )
        .unwrap();

        // True owner whose previous weekly cycle expired
        let acc_expired = db
            .add_account(
                "Anhduyy1212@gmail.com".to_string(),
                "codex".to_string(),
                "codex_home".to_string(),
                Some(r"C:\Users\demo\.codex".to_string()),
                "#F59E0B".to_string(),
            )
            .unwrap();
        db.set_account_identity(
            &acc_expired.id,
            Some(now - 3_600),
            Some("plus".to_string()),
            None,
            Some("cid-anhduy".to_string()),
        )
        .unwrap();

        // Orphan auto-created card holding both the forked gamer file and real anhduy file
        let new_anchor = now + 550_000;
        let orphan = db
            .add_account(
                "Codex PLUS #5 · reset T3 08:58".to_string(),
                "codex".to_string(),
                "codex_home".to_string(),
                Some(r"C:\Users\demo\.codex".to_string()),
                "#10B981".to_string(),
            )
            .unwrap();
        db.set_auto_label(&orphan.id, true).unwrap();
        db.set_account_identity(
            &orphan.id,
            Some(new_anchor),
            Some("plus".to_string()),
            None,
            None,
        )
        .unwrap();

        let fork_file = dir.join("fork.jsonl");
        std::fs::write(
            &fork_file,
            serde_json::json!({
                "timestamp": "2026-12-01T06:58:14.000Z",
                "type": "session_meta",
                "payload": { "creator_account_id": "cid-gamer" }
            })
            .to_string(),
        )
        .unwrap();

        let ts1 = Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true);
        let ts2 = (Utc::now() + chrono::Duration::seconds(30))
            .to_rfc3339_opts(SecondsFormat::Millis, true);

        let real_file = dir.join("real.jsonl");
        std::fs::write(
            &real_file,
            serde_json::json!({
                "timestamp": ts1,
                "type": "session_meta",
                "payload": { "creator_account_id": "cid-anhduy" }
            })
            .to_string(),
        )
        .unwrap();

        db.insert_parsed_snapshots(
            &orphan.id,
            &fork_file.to_string_lossy(),
            &[ParsedRateLimits {
                captured_at: ts1,
                plan_type: Some("plus".to_string()),
                windows: vec![ParsedRateWindow {
                    window: "weekly".to_string(),
                    used_percent: 4.0,
                    window_minutes: Some(10080),
                    resets_at: new_anchor,
                }],
            }],
        )
        .unwrap();
        db.insert_parsed_snapshots(
            &orphan.id,
            &real_file.to_string_lossy(),
            &[ParsedRateLimits {
                captured_at: ts2,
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

        let merged = merge_orphan_auto_accounts(&db).unwrap();
        assert_eq!(merged, 1);

        let statuses = db.get_latest_statuses().unwrap();
        assert_eq!(statuses.len(), 2);

        let anhduy = statuses
            .iter()
            .find(|s| s.account.id == acc_expired.id)
            .expect("Anhduyy1212 preserved");
        assert_eq!(anhduy.account.weekly_anchor, Some(new_anchor));
        assert_eq!(anhduy.window_weekly.as_ref().unwrap().used_percent, 18.0);

        let gamer = statuses
            .iter()
            .find(|s| s.account.id == acc_active.id)
            .expect("gamerjaquely untouched");
        assert_eq!(gamer.account.weekly_anchor, Some(now + 300_000));

        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn merges_orphan_auto_account_on_early_global_reset_with_fresh_session() {
        let dir = temp_dir("merge_orphan_early_reset");
        let db = DbState::open(&dir.join("test.db")).unwrap();
        let now = Utc::now().timestamp();

        // Owner still has an unexpired weekly_anchor (global reset happened early)
        let owner = db
            .add_account(
                "Anhduyy1212@gmail.com".to_string(),
                "codex".to_string(),
                "codex_home".to_string(),
                Some(r"C:\Users\demo\.codex".to_string()),
                "#F59E0B".to_string(),
            )
            .unwrap();
        db.set_account_identity(
            &owner.id,
            Some(now + 400_000),
            Some("plus".to_string()),
            None,
            Some("cid-anhduy".to_string()),
        )
        .unwrap();

        let new_anchor = now + 604_800;
        let orphan = db
            .add_account(
                "Codex PLUS #5 · reset T4 12:07".to_string(),
                "codex".to_string(),
                "codex_home".to_string(),
                Some(r"C:\Users\demo\.codex".to_string()),
                "#10B981".to_string(),
            )
            .unwrap();
        db.set_auto_label(&orphan.id, true).unwrap();
        db.set_account_identity(
            &orphan.id,
            Some(new_anchor),
            Some("plus".to_string()),
            None,
            None,
        )
        .unwrap();

        let created_ts = Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true);
        let snap_ts = (Utc::now() + chrono::Duration::seconds(5))
            .to_rfc3339_opts(SecondsFormat::Millis, true);

        let fresh_file = dir.join("fresh.jsonl");
        std::fs::write(
            &fresh_file,
            serde_json::json!({
                "timestamp": created_ts,
                "type": "session_meta",
                "payload": {
                    "creator_account_id": "cid-anhduy",
                    "history_mode": "paginated"
                }
            })
            .to_string(),
        )
        .unwrap();

        db.insert_parsed_snapshots(
            &orphan.id,
            &fresh_file.to_string_lossy(),
            &[ParsedRateLimits {
                captured_at: snap_ts,
                plan_type: Some("plus".to_string()),
                windows: vec![ParsedRateWindow {
                    window: "weekly".to_string(),
                    used_percent: 2.0,
                    window_minutes: Some(10080),
                    resets_at: new_anchor,
                }],
            }],
        )
        .unwrap();

        let merged = merge_orphan_auto_accounts(&db).unwrap();
        assert_eq!(merged, 1);

        let statuses = db.get_latest_statuses().unwrap();
        assert_eq!(statuses.len(), 1);
        assert_eq!(statuses[0].account.id, owner.id);
        assert_eq!(statuses[0].account.weekly_anchor, Some(new_anchor));

        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn merges_synced_orphan_auto_account_matching_unique_owner_anchor() {
        let dir = temp_dir("merge_synced_orphan");
        let db = DbState::open(&dir.join("test.db")).unwrap();
        let now = Utc::now().timestamp();
        let new_anchor = now + 604_800;

        let owner = db
            .add_account(
                "dathoangbrobim1504@gmail.com".to_string(),
                "codex".to_string(),
                "codex_home".to_string(),
                Some(r"C:\Users\office\.codex".to_string()),
                "#8B5CF6".to_string(),
            )
            .unwrap();
        db.set_account_identity(
            &owner.id,
            Some(new_anchor),
            Some("plus".to_string()),
            None,
            Some("cid-dathoang".to_string()),
        )
        .unwrap();

        let orphan = db
            .add_account(
                "Codex PLUS #5 · reset T4 14:19".to_string(),
                "codex".to_string(),
                "codex_home".to_string(),
                Some(r"C:\Users\office\.codex".to_string()),
                "#10B981".to_string(),
            )
            .unwrap();
        db.set_auto_label(&orphan.id, true).unwrap();
        db.set_account_identity(
            &orphan.id,
            Some(new_anchor + 10),
            Some("plus".to_string()),
            None,
            None,
        )
        .unwrap();

        let snap_ts = Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true);
        db.insert_synced_snapshot(
            &orphan.id,
            &snap_ts,
            "weekly",
            12.0,
            new_anchor + 10,
            Some("plus"),
            "sync:NGUYENHOANG",
        )
        .unwrap();

        let merged = merge_orphan_auto_accounts(&db).unwrap();
        assert_eq!(merged, 1);

        let statuses = db.get_latest_statuses().unwrap();
        assert_eq!(statuses.len(), 1);
        assert_eq!(statuses[0].account.id, owner.id);
        assert_eq!(statuses[0].window_weekly.as_ref().unwrap().used_percent, 12.0);

        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn merges_older_cycle_orphan_with_fresh_session_without_downgrading_owner_anchor() {
        let dir = temp_dir("merge_older_orphan");
        let db = DbState::open(&dir.join("test.db")).unwrap();
        let now = Utc::now().timestamp();
        let owner_anchor = now + 500_000;
        let older_anchor = now + 200_000;

        let owner = db
            .add_account(
                "Anhduyy1212@gmail.com".to_string(),
                "codex".to_string(),
                "codex_home".to_string(),
                Some(r"C:\Users\demo\.codex".to_string()),
                "#F59E0B".to_string(),
            )
            .unwrap();
        db.set_account_identity(
            &owner.id,
            Some(owner_anchor),
            Some("plus".to_string()),
            None,
            Some("cid-anhduy".to_string()),
        )
        .unwrap();

        let orphan = db
            .add_account(
                "Codex PLUS #8 · reset T4 12:07".to_string(),
                "codex".to_string(),
                "codex_home".to_string(),
                Some(r"C:\Users\demo\.codex".to_string()),
                "#10B981".to_string(),
            )
            .unwrap();
        db.set_auto_label(&orphan.id, true).unwrap();
        db.set_account_identity(
            &orphan.id,
            Some(older_anchor),
            Some("plus".to_string()),
            None,
            None,
        )
        .unwrap();

        let created_ts = Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true);
        let snap_ts = (Utc::now() + chrono::Duration::seconds(4))
            .to_rfc3339_opts(SecondsFormat::Millis, true);

        let fresh_file = dir.join("older_fresh.jsonl");
        std::fs::write(
            &fresh_file,
            serde_json::json!({
                "timestamp": created_ts,
                "type": "session_meta",
                "payload": {
                    "creator_account_id": "cid-anhduy",
                    "history_mode": "paginated"
                }
            })
            .to_string(),
        )
        .unwrap();

        db.insert_parsed_snapshots(
            &orphan.id,
            &fresh_file.to_string_lossy(),
            &[ParsedRateLimits {
                captured_at: snap_ts,
                plan_type: Some("plus".to_string()),
                windows: vec![ParsedRateWindow {
                    window: "weekly".to_string(),
                    used_percent: 33.0,
                    window_minutes: Some(10080),
                    resets_at: older_anchor,
                }],
            }],
        )
        .unwrap();

        let merged = merge_orphan_auto_accounts(&db).unwrap();
        assert_eq!(merged, 1);

        let statuses = db.get_latest_statuses().unwrap();
        assert_eq!(statuses.len(), 1);
        assert_eq!(statuses[0].account.id, owner.id);
        assert_eq!(statuses[0].account.weekly_anchor, Some(owner_anchor));

        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn does_not_merge_orphan_into_expired_owner_from_stale_resumed_thread() {
        let dir = temp_dir("no_merge_stale_resume");
        let db = DbState::open(&dir.join("test.db")).unwrap();
        let now = Utc::now().timestamp();

        let owner_expired = db
            .add_account(
                "Anhduyy1212@gmail.com".to_string(),
                "codex".to_string(),
                "codex_home".to_string(),
                Some(r"C:\Users\demo\.codex".to_string()),
                "#F59E0B".to_string(),
            )
            .unwrap();
        db.set_account_identity(
            &owner_expired.id,
            Some(now - 3_600),
            Some("plus".to_string()),
            None,
            Some("cid-anhduy".to_string()),
        )
        .unwrap();

        let new_anchor = now + 550_000;
        let orphan = db
            .add_account(
                "Codex PLUS #5 · reset T6 13:03".to_string(),
                "codex".to_string(),
                "codex_home".to_string(),
                Some(r"C:\Users\demo\.codex".to_string()),
                "#10B981".to_string(),
            )
            .unwrap();
        db.set_auto_label(&orphan.id, true).unwrap();
        db.set_account_identity(
            &orphan.id,
            Some(new_anchor),
            Some("plus".to_string()),
            None,
            None,
        )
        .unwrap();

        // Stale session created 2 days ago (not fresh), resumed under a different account
        let stale_created = (Utc::now() - chrono::Duration::days(2))
            .to_rfc3339_opts(SecondsFormat::Millis, true);
        let snap_ts = Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true);

        let stale_file = dir.join("stale_resume.jsonl");
        std::fs::write(
            &stale_file,
            serde_json::json!({
                "timestamp": stale_created,
                "type": "session_meta",
                "payload": { "creator_account_id": "cid-anhduy" }
            })
            .to_string(),
        )
        .unwrap();

        db.insert_parsed_snapshots(
            &orphan.id,
            &stale_file.to_string_lossy(),
            &[ParsedRateLimits {
                captured_at: snap_ts,
                plan_type: Some("plus".to_string()),
                windows: vec![ParsedRateWindow {
                    window: "weekly".to_string(),
                    used_percent: 4.0,
                    window_minutes: Some(10080),
                    resets_at: new_anchor,
                }],
            }],
        )
        .unwrap();

        let merged = merge_orphan_auto_accounts(&db).unwrap();
        assert_eq!(merged, 0);

        let statuses = db.get_latest_statuses().unwrap();
        assert_eq!(statuses.len(), 2);

        let _ = std::fs::remove_dir_all(dir);
    }
}
