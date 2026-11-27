use crate::codex_parser::ParsedRateLimits;
use chrono::{DateTime, SecondsFormat, Utc};
use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use std::path::Path;
use std::sync::Mutex;
use uuid::Uuid;

pub fn normalize_utc_iso(raw: &str) -> String {
    let trimmed = raw.trim();
    if let Ok(dt) = DateTime::parse_from_rfc3339(trimmed) {
        return dt
            .with_timezone(&Utc)
            .to_rfc3339_opts(SecondsFormat::Millis, true);
    }
    trimmed.to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IgnoredAnchor {
    pub path: String,
    pub anchor: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Account {
    pub id: String,
    pub label: String,
    pub provider: String, // "codex" | "antigravity"
    pub source: String,   // "codex_home" | "manual"
    pub path: Option<String>,
    pub color: String,
    pub created_at: String,
    pub weekly_anchor: Option<i64>,
    pub plan_type: Option<String>,
    pub last_seen_at: Option<String>,
    pub auto_label: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotRecord {
    pub id: i64,
    pub account_id: String,
    pub captured_at: String,
    pub window: String, // "5h" | "weekly"
    pub used_percent: f64,
    pub resets_at: i64,
    pub plan_type: Option<String>,
    pub source_file: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountStatus {
    pub account: Account,
    pub window_5h: Option<SnapshotRecord>,
    pub window_weekly: Option<SnapshotRecord>,
    pub last_updated: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub warn_amber_threshold: f64,
    pub warn_red_threshold: f64,
    pub notify_threshold_1: f64,
    pub notify_threshold_2: f64,
    pub notify_on_reset: bool,
    pub accent_theme: String,
    pub poll_interval_secs: u64,
    #[serde(default)]
    pub sync_folder_path: Option<String>,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            warn_amber_threshold: 60.0,
            warn_red_threshold: 85.0,
            notify_threshold_1: 80.0,
            notify_threshold_2: 90.0,
            notify_on_reset: true,
            accent_theme: "cyan".to_string(),
            poll_interval_secs: 30,
            sync_folder_path: None,
        }
    }
}

pub struct DbState {
    conn: Mutex<Connection>,
}

impl DbState {
    pub fn open(db_path: &Path) -> Result<Self, String> {
        if let Some(parent) = db_path.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create app data directory: {e}"))?;
        }
        let conn =
            Connection::open(db_path).map_err(|e| format!("Failed to open SQLite DB: {e}"))?;
        conn.execute_batch(
            "
            PRAGMA journal_mode = WAL;
            PRAGMA foreign_keys = ON;

            CREATE TABLE IF NOT EXISTS accounts (
                id TEXT PRIMARY KEY,
                label TEXT NOT NULL,
                provider TEXT NOT NULL CHECK(provider IN ('codex', 'antigravity')),
                source TEXT NOT NULL CHECK(source IN ('codex_home', 'manual')),
                path TEXT,
                color TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS snapshots (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                account_id TEXT NOT NULL,
                captured_at TEXT NOT NULL,
                window TEXT NOT NULL CHECK(window IN ('5h', 'weekly')),
                used_percent REAL NOT NULL,
                resets_at INTEGER NOT NULL,
                plan_type TEXT,
                source_file TEXT,
                FOREIGN KEY(account_id) REFERENCES accounts(id) ON DELETE CASCADE,
                UNIQUE(account_id, window, captured_at)
            );

            CREATE INDEX IF NOT EXISTS idx_snapshots_account_window_time
                ON snapshots(account_id, window, captured_at DESC);

            CREATE TABLE IF NOT EXISTS file_offsets (
                file_path TEXT PRIMARY KEY,
                byte_offset INTEGER NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS alert_history (
                account_id TEXT NOT NULL,
                window TEXT NOT NULL,
                resets_at INTEGER NOT NULL,
                level TEXT NOT NULL,
                sent_at TEXT NOT NULL,
                PRIMARY KEY (account_id, window, resets_at, level)
            );
            ",
        )
        .map_err(|e| format!("Failed to initialize DB schema: {e}"))?;

        Self::ensure_column(&conn, "accounts", "weekly_anchor", "INTEGER")?;
        Self::ensure_column(&conn, "accounts", "plan_type", "TEXT")?;
        Self::ensure_column(&conn, "accounts", "last_seen_at", "TEXT")?;
        Self::ensure_column(
            &conn,
            "accounts",
            "auto_label",
            "INTEGER NOT NULL DEFAULT 0",
        )?;

        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    fn ensure_column(
        conn: &Connection,
        table: &str,
        column: &str,
        decl: &str,
    ) -> Result<(), String> {
        let pragma = format!("PRAGMA table_info({table})");
        let mut stmt = conn.prepare(&pragma).map_err(|e| e.to_string())?;
        let exists = stmt
            .query_map([], |row| row.get::<_, String>(1))
            .map_err(|e| e.to_string())?
            .flatten()
            .any(|name| name == column);

        if !exists {
            let alter = format!("ALTER TABLE {table} ADD COLUMN {column} {decl}");
            conn.execute(&alter, []).map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    fn row_to_account(row: &Row) -> rusqlite::Result<Account> {
        Ok(Account {
            id: row.get(0)?,
            label: row.get(1)?,
            provider: row.get(2)?,
            source: row.get(3)?,
            path: row.get(4)?,
            color: row.get(5)?,
            created_at: row.get(6)?,
            weekly_anchor: row.get(7)?,
            plan_type: row.get(8)?,
            last_seen_at: row.get(9)?,
            auto_label: row.get::<_, i64>(10).unwrap_or(0) != 0,
        })
    }

    pub fn list_accounts(&self) -> Result<Vec<Account>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT id, label, provider, source, path, color, created_at,
                        weekly_anchor, plan_type, last_seen_at, auto_label
                 FROM accounts ORDER BY created_at ASC",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map([], Self::row_to_account)
            .map_err(|e| e.to_string())?;

        let mut out = Vec::new();
        for row in rows {
            out.push(row.map_err(|e| e.to_string())?);
        }
        Ok(out)
    }

    pub fn add_account(
        &self,
        label: String,
        provider: String,
        source: String,
        path: Option<String>,
        color: String,
    ) -> Result<Account, String> {
        let id = Uuid::new_v4().to_string();
        let created_at = Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true);
        let clean_path = path.and_then(|p| {
            let trimmed = p.trim().to_string();
            if trimmed.is_empty() {
                None
            } else {
                Some(trimmed)
            }
        });

        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO accounts (id, label, provider, source, path, color, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![id, label, provider, source, clean_path, color, created_at],
        )
        .map_err(|e| e.to_string())?;

        Ok(Account {
            id,
            label,
            provider,
            source,
            path: clean_path,
            color,
            created_at,
            weekly_anchor: None,
            plan_type: None,
            last_seen_at: None,
            auto_label: false,
        })
    }

    pub fn update_account(
        &self,
        id: &str,
        label: String,
        provider: String,
        source: String,
        path: Option<String>,
        color: String,
    ) -> Result<Account, String> {
        let clean_path = path.and_then(|p| {
            let trimmed = p.trim().to_string();
            if trimmed.is_empty() {
                None
            } else {
                Some(trimmed)
            }
        });

        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let updated = conn
            .execute(
                "UPDATE accounts
                 SET label = ?1, provider = ?2, source = ?3, path = ?4, color = ?5, auto_label = 0
                 WHERE id = ?6",
                params![label, provider, source, clean_path, color, id],
            )
            .map_err(|e| e.to_string())?;

        if updated == 0 {
            return Err("Account not found".to_string());
        }

        let acc = conn
            .query_row(
                "SELECT id, label, provider, source, path, color, created_at,
                        weekly_anchor, plan_type, last_seen_at, auto_label
                 FROM accounts WHERE id = ?1",
                params![id],
                Self::row_to_account,
            )
            .map_err(|e| e.to_string())?;

        Ok(acc)
    }

    pub fn set_account_identity(
        &self,
        id: &str,
        weekly_anchor: Option<i64>,
        plan_type: Option<String>,
        last_seen_at: Option<String>,
    ) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE accounts
             SET weekly_anchor = COALESCE(?1, weekly_anchor),
                 plan_type = COALESCE(?2, plan_type),
                 last_seen_at = COALESCE(?3, last_seen_at)
             WHERE id = ?4",
            params![weekly_anchor, plan_type, last_seen_at, id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn set_auto_label(&self, id: &str, auto_label: bool) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE accounts SET auto_label = ?1 WHERE id = ?2",
            params![if auto_label { 1 } else { 0 }, id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn set_label(&self, id: &str, label: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE accounts SET label = ?1 WHERE id = ?2",
            params![label, id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn get_json_setting<T: DeserializeOwned + Default>(&self, key: &str) -> Result<T, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let raw: Option<String> = conn
            .query_row(
                "SELECT value FROM settings WHERE key = ?1",
                params![key],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;
        match raw {
            Some(json) => Ok(serde_json::from_str(&json).unwrap_or_default()),
            None => Ok(T::default()),
        }
    }

    pub fn set_json_setting<T: Serialize>(&self, key: &str, value: &T) -> Result<(), String> {
        let json = serde_json::to_string(value).map_err(|e| e.to_string())?;
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO settings (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![key, json],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn delete_account(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM accounts WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn get_file_offset(&self, file_path: &str) -> Result<u64, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let offset: Option<i64> = conn
            .query_row(
                "SELECT byte_offset FROM file_offsets WHERE file_path = ?1",
                params![file_path],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;
        Ok(offset.unwrap_or(0).max(0) as u64)
    }

    pub fn set_file_offset(&self, file_path: &str, byte_offset: u64) -> Result<(), String> {
        let now = Utc::now().to_rfc3339();
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO file_offsets (file_path, byte_offset, updated_at)
             VALUES (?1, ?2, ?3)
             ON CONFLICT(file_path) DO UPDATE SET
               byte_offset = excluded.byte_offset,
               updated_at = excluded.updated_at",
            params![file_path, byte_offset as i64, now],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn insert_parsed_snapshots(
        &self,
        account_id: &str,
        source_file: &str,
        records: &[ParsedRateLimits],
    ) -> Result<usize, String> {
        if records.is_empty() {
            return Ok(0);
        }
        let mut conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        let mut inserted = 0usize;
        {
            let mut stmt = tx
                .prepare(
                    "INSERT OR IGNORE INTO snapshots
                     (account_id, captured_at, window, used_percent, resets_at, plan_type, source_file)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                )
                .map_err(|e| e.to_string())?;

            for rec in records {
                let norm_ts = normalize_utc_iso(&rec.captured_at);
                for w in &rec.windows {
                    let changed = stmt
                        .execute(params![
                            account_id,
                            norm_ts,
                            w.window,
                            w.used_percent,
                            w.resets_at,
                            rec.plan_type,
                            source_file
                        ])
                        .map_err(|e| e.to_string())?;
                    inserted += changed;
                }
            }
        }
        tx.commit().map_err(|e| e.to_string())?;
        Ok(inserted)
    }

    pub fn insert_manual_snapshot(
        &self,
        account_id: &str,
        window: &str,
        used_percent: f64,
        resets_at: i64,
        plan_type: Option<String>,
    ) -> Result<(), String> {
        let captured_at = Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true);
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT OR IGNORE INTO snapshots
             (account_id, captured_at, window, used_percent, resets_at, plan_type, source_file)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                account_id,
                captured_at,
                window,
                used_percent.clamp(0.0, 100.0),
                resets_at,
                plan_type,
                Some("manual")
            ],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn insert_synced_snapshot(
        &self,
        account_id: &str,
        captured_at: &str,
        window: &str,
        used_percent: f64,
        resets_at: i64,
        plan_type: Option<&str>,
        source_file: &str,
    ) -> Result<bool, String> {
        let norm_ts = normalize_utc_iso(captured_at);
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let changed = conn
            .execute(
                "INSERT OR IGNORE INTO snapshots
                 (account_id, captured_at, window, used_percent, resets_at, plan_type, source_file)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                params![
                    account_id,
                    norm_ts,
                    window,
                    used_percent.clamp(0.0, 100.0),
                    resets_at,
                    plan_type,
                    source_file
                ],
            )
            .map_err(|e| e.to_string())?;
        Ok(changed > 0)
    }

    pub fn list_recent_snapshots_all(&self, cutoff_iso: &str) -> Result<Vec<SnapshotRecord>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT id, account_id, captured_at, window, used_percent, resets_at, plan_type, source_file
                 FROM snapshots
                 WHERE captured_at >= ?1
                 ORDER BY captured_at ASC, id ASC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![cutoff_iso], |row| {
                Ok(SnapshotRecord {
                    id: row.get(0)?,
                    account_id: row.get(1)?,
                    captured_at: row.get(2)?,
                    window: row.get(3)?,
                    used_percent: row.get(4)?,
                    resets_at: row.get(5)?,
                    plan_type: row.get(6)?,
                    source_file: row.get(7)?,
                })
            })
            .map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r.map_err(|e| e.to_string())?);
        }
        Ok(out)
    }

    pub fn get_or_create_machine_id(&self) -> Result<String, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let existing: Option<String> = conn
            .query_row(
                "SELECT value FROM settings WHERE key = 'machine_id'",
                [],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;
        if let Some(id) = existing {
            if !id.trim().is_empty() {
                return Ok(id);
            }
        }
        let id = Uuid::new_v4().to_string();
        conn.execute(
            "INSERT INTO settings (key, value) VALUES ('machine_id', ?1)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![id],
        )
        .map_err(|e| e.to_string())?;
        Ok(id)
    }

    fn fetch_latest_window(
        conn: &Connection,
        account_id: &str,
        window: &str,
    ) -> Result<Option<SnapshotRecord>, String> {
        conn.query_row(
            "SELECT id, account_id, captured_at, window, used_percent, resets_at, plan_type, source_file
             FROM snapshots
             WHERE account_id = ?1 AND window = ?2
             ORDER BY resets_at DESC, captured_at DESC, used_percent DESC, id DESC
             LIMIT 1",
            params![account_id, window],
            |row| {
                Ok(SnapshotRecord {
                    id: row.get(0)?,
                    account_id: row.get(1)?,
                    captured_at: row.get(2)?,
                    window: row.get(3)?,
                    used_percent: row.get(4)?,
                    resets_at: row.get(5)?,
                    plan_type: row.get(6)?,
                    source_file: row.get(7)?,
                })
            },
        )
        .optional()
        .map_err(|e| e.to_string())
    }

    pub fn get_latest_statuses(&self) -> Result<Vec<AccountStatus>, String> {
        let accounts = self.list_accounts()?;
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut statuses = Vec::with_capacity(accounts.len());

        for account in accounts {
            let window_5h = Self::fetch_latest_window(&conn, &account.id, "5h")?;
            let window_weekly = Self::fetch_latest_window(&conn, &account.id, "weekly")?;
            let last_updated = match (&window_5h, &window_weekly) {
                (Some(a), Some(b)) => {
                    if a.captured_at >= b.captured_at {
                        Some(a.captured_at.clone())
                    } else {
                        Some(b.captured_at.clone())
                    }
                }
                (Some(a), None) => Some(a.captured_at.clone()),
                (None, Some(b)) => Some(b.captured_at.clone()),
                (None, None) => None,
            };

            statuses.push(AccountStatus {
                account,
                window_5h,
                window_weekly,
                last_updated,
            });
        }

        Ok(statuses)
    }

    pub fn get_history(
        &self,
        account_id: &str,
        window: Option<&str>,
        limit: usize,
    ) -> Result<Vec<SnapshotRecord>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let capped = limit.clamp(1, 2000) as i64;
        let mut out = Vec::new();

        if let Some(w) = window {
            let mut stmt = conn
                .prepare(
                    "SELECT id, account_id, captured_at, window, used_percent, resets_at, plan_type, source_file
                     FROM snapshots
                     WHERE account_id = ?1 AND window = ?2
                     ORDER BY captured_at DESC, id DESC
                     LIMIT ?3",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![account_id, w, capped], |row| {
                    Ok(SnapshotRecord {
                        id: row.get(0)?,
                        account_id: row.get(1)?,
                        captured_at: row.get(2)?,
                        window: row.get(3)?,
                        used_percent: row.get(4)?,
                        resets_at: row.get(5)?,
                        plan_type: row.get(6)?,
                        source_file: row.get(7)?,
                    })
                })
                .map_err(|e| e.to_string())?;
            for r in rows {
                out.push(r.map_err(|e| e.to_string())?);
            }
        } else {
            let mut stmt = conn
                .prepare(
                    "SELECT id, account_id, captured_at, window, used_percent, resets_at, plan_type, source_file
                     FROM snapshots
                     WHERE account_id = ?1
                     ORDER BY captured_at DESC, id DESC
                     LIMIT ?2",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![account_id, capped], |row| {
                    Ok(SnapshotRecord {
                        id: row.get(0)?,
                        account_id: row.get(1)?,
                        captured_at: row.get(2)?,
                        window: row.get(3)?,
                        used_percent: row.get(4)?,
                        resets_at: row.get(5)?,
                        plan_type: row.get(6)?,
                        source_file: row.get(7)?,
                    })
                })
                .map_err(|e| e.to_string())?;
            for r in rows {
                out.push(r.map_err(|e| e.to_string())?);
            }
        }

        out.reverse();
        Ok(out)
    }

    pub fn get_settings(&self) -> Result<AppSettings, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let raw: Option<String> = conn
            .query_row(
                "SELECT value FROM settings WHERE key = 'app_settings'",
                [],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;

        match raw {
            Some(json) => Ok(serde_json::from_str(&json).unwrap_or_default()),
            None => Ok(AppSettings::default()),
        }
    }

    pub fn save_settings(&self, settings: &AppSettings) -> Result<(), String> {
        let json = serde_json::to_string(settings).map_err(|e| e.to_string())?;
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO settings (key, value) VALUES ('app_settings', ?1)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![json],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn mark_alert_if_new(
        &self,
        account_id: &str,
        window: &str,
        resets_at: i64,
        level: &str,
    ) -> Result<bool, String> {
        let now = Utc::now().to_rfc3339();
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let inserted = conn
            .execute(
                "INSERT OR IGNORE INTO alert_history (account_id, window, resets_at, level, sent_at)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                params![account_id, window, resets_at, level, now],
            )
            .map_err(|e| e.to_string())?;
        Ok(inserted > 0)
    }
}
