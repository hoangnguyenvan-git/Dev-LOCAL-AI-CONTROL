pub mod codex_parser;
pub mod commands;
pub mod db;
pub mod sync;
pub mod watcher;

use db::DbState;
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Emitter, Manager,
};

fn toggle_main_window(app: &tauri::AppHandle, show_only: bool) {
    if let Some(window) = app.get_webview_window("main") {
        let is_visible = window.is_visible().unwrap_or(false);
        if is_visible && !show_only {
            let _ = window.hide();
        } else {
            let _ = window.show();
            let _ = window.unminimize();
            let _ = window.set_focus();
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let data_dir = app
                .path()
                .app_data_dir()
                .map_err(|e| format!("Could not resolve app data dir: {e}"))?;
            let db_path = data_dir.join("quota_pulse.db");
            let db_state = DbState::open(&db_path)?;
            if db_state
                .list_accounts()
                .map(|list| list.is_empty())
                .unwrap_or(false)
            {
                let _ = commands::discover_and_register_codex_accounts(&db_state);
            }
            app.manage(db_state);

            let show_item = MenuItem::with_id(app, "show", "Mở Quota Pulse", true, None::<&str>)?;
            let hide_item = MenuItem::with_id(app, "hide", "Ẩn xuống khay", true, None::<&str>)?;
            let rescan_item =
                MenuItem::with_id(app, "rescan", "Quét lại log ngay", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Thoát", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_item, &hide_item, &rescan_item, &quit_item])?;

            let mut tray_builder = TrayIconBuilder::with_id("main-tray")
                .menu(&menu)
                .tooltip("Quota Pulse")
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => toggle_main_window(app, true),
                    "hide" => {
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.hide();
                        }
                    }
                    "rescan" => {
                        let db = app.state::<DbState>();
                        let _ = watcher::scan_all_accounts(&db);
                        watcher::evaluate_alerts_and_tray(app, &db);
                        let _ = app.emit("snapshots-updated", ());
                    }
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        toggle_main_window(tray.app_handle(), false);
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }

            tray_builder.build(app)?;
            watcher::spawn_background_watcher(app.handle().clone());

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::list_accounts,
            commands::add_account,
            commands::update_account,
            commands::delete_account,
            commands::get_latest,
            commands::get_history,
            commands::add_manual_snapshot,
            commands::get_settings,
            commands::set_settings,
            commands::rescan_account,
            commands::rescan_all,
            commands::auto_discover_codex_accounts,
            commands::sync_now,
            commands::export_sync_file,
            commands::import_sync_file,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
