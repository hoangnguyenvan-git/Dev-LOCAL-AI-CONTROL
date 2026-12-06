use crate::account_router::{make_auto_label, normalize_path_key, ANCHOR_TOLERANCE_SECS};
use crate::codex_parser::ParsedRateLimits;
use chrono::{DateTime, SecondsFormat, Utc};
use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use std::collections::HashSet;
use std::path::Path;
use std::sync::Mutex;
use uuid::Uuid;

const AUTO_PALETTE: [&str; 6] = [
    "#6366F1", "#0EA5E9", "#10B981", "#8B5CF6", "#F59E0B", "#EC4899",
];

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
    pub codex_account_id: Option<String>,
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
        let mut conn =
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
        Self::ensure_column(&conn, "accounts", "codex_account_id", "TEXT")?;

        Self::backfill_account_identities(&conn)?;
        Self::repair_mixed_unexpired_codex_accounts(&mut conn)?;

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
            codex_account_id: row.get(11)?,
        })
    }

    pub fn list_accounts(&self) -> Result<Vec<Account>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT id, label, provider, source, path, color, created_at,
                        weekly_anchor, plan_type, last_seen_at, auto_label, codex_account_id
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
            codex_account_id: None,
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
                        weekly_anchor, plan_type, last_seen_at, auto_label, codex_account_id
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
        codex_account_id: Option<String>,
    ) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE accounts
             SET weekly_anchor = COALESCE(?1, weekly_anchor),
                 plan_type = COALESCE(?2, plan_type),
                 last_seen_at = CASE
                     WHEN ?3 IS NOT NULL AND (last_seen_at IS NULL OR last_seen_at < ?3) THEN ?3
                     ELSE last_seen_at
                 END,
                 codex_account_id = COALESCE(?4, codex_account_id)
             WHERE id = ?5",
            params![weekly_anchor, plan_type, last_seen_at, codex_account_id, id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn set_account_path(&self, id: &str, path: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE accounts
             SET path = ?1
             WHERE id = ?2 AND (path IS NULL OR TRIM(path) = '')",
            params![path, id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn list_distinct_source_files_for_account(
        &self,
        account_id: &str,
        limit: usize,
    ) -> Result<Vec<String>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT source_file
                 FROM snapshots
                 WHERE account_id = ?1
                   AND window = 'weekly'
                   AND source_file IS NOT NULL
                   AND source_file != 'manual'
                   AND source_file NOT LIKE 'sync:%'
                 GROUP BY source_file
                 ORDER BY MAX(captured_at) DESC
                 LIMIT ?2",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![account_id, limit as i64], |row| {
                row.get::<_, String>(0)
            })
            .map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r.map_err(|e| e.to_string())?);
        }
        Ok(out)
    }

    pub fn get_first_weekly_account_for_file(
        &self,
        source_file: &str,
    ) -> Result<Option<String>, String> {
        Ok(self
            .get_first_weekly_snapshot_for_file(source_file)?
            .map(|(account_id, _)| account_id))
    }

    pub fn get_first_weekly_snapshot_for_file(
        &self,
        source_file: &str,
    ) -> Result<Option<(String, String)>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.query_row(
            "SELECT account_id, captured_at
             FROM snapshots
             WHERE source_file = ?1 AND window = 'weekly'
             ORDER BY captured_at ASC, id ASC
             LIMIT 1",
            params![source_file],
            |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)),
        )
        .optional()
        .map_err(|e| e.to_string())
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

    pub fn merge_account_into(&self, source_id: &str, target_id: &str) -> Result<(), String> {
        if source_id == target_id {
            return Ok(());
        }
        let mut conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;

        let source_info: Option<(Option<i64>, Option<String>, Option<String>)> = tx
            .query_row(
                "SELECT weekly_anchor, plan_type, last_seen_at FROM accounts WHERE id = ?1",
                params![source_id],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .optional()
            .map_err(|e| e.to_string())?;

        let Some((src_anchor, src_plan, src_last_seen)) = source_info else {
            return Ok(());
        };

        let target_anchor: Option<i64> = tx
            .query_row(
                "SELECT weekly_anchor FROM accounts WHERE id = ?1",
                params![target_id],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?
            .flatten();

        tx.execute(
            "UPDATE OR IGNORE snapshots SET account_id = ?1 WHERE account_id = ?2",
            params![target_id, source_id],
        )
        .map_err(|e| e.to_string())?;
        tx.execute(
            "DELETE FROM snapshots WHERE account_id = ?1",
            params![source_id],
        )
        .map_err(|e| e.to_string())?;

        tx.execute(
            "UPDATE OR IGNORE alert_history SET account_id = ?1 WHERE account_id = ?2",
            params![target_id, source_id],
        )
        .map_err(|e| e.to_string())?;
        tx.execute(
            "DELETE FROM alert_history WHERE account_id = ?1",
            params![source_id],
        )
        .map_err(|e| e.to_string())?;

        let next_anchor = match (src_anchor, target_anchor) {
            (Some(sa), Some(ta)) if sa > ta => Some(sa),
            (Some(sa), None) => Some(sa),
            _ => None,
        };

        tx.execute(
            "UPDATE accounts
             SET weekly_anchor = COALESCE(?1, weekly_anchor),
                 plan_type = COALESCE(?2, plan_type),
                 last_seen_at = CASE
                     WHEN ?3 IS NOT NULL AND (last_seen_at IS NULL OR last_seen_at < ?3) THEN ?3
                     ELSE last_seen_at
                 END
             WHERE id = ?4",
            params![next_anchor, src_plan, src_last_seen, target_id],
        )
        .map_err(|e| e.to_string())?;

        tx.execute("DELETE FROM accounts WHERE id = ?1", params![source_id])
            .map_err(|e| e.to_string())?;

        tx.commit().map_err(|e| e.to_string())?;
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
             ORDER BY CAST((resets_at + 450) / 900 AS INTEGER) DESC, captured_at DESC, used_percent DESC, id DESC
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

    fn backfill_account_identities(conn: &Connection) -> Result<(), String> {
        let mut stmt = conn
            .prepare(
                "SELECT id FROM accounts
                 WHERE provider = 'codex' AND source = 'codex_home' AND weekly_anchor IS NULL",
            )
            .map_err(|e| e.to_string())?;
        let ids: Vec<String> = stmt
            .query_map([], |row| row.get::<_, String>(0))
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;

        for id in ids {
            let latest: Option<(i64, Option<String>, String)> = conn
                .query_row(
                    "SELECT resets_at, plan_type, captured_at
                     FROM snapshots
                     WHERE account_id = ?1 AND window = 'weekly'
                     ORDER BY captured_at DESC, id DESC
                     LIMIT 1",
                    params![id],
                    |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
                )
                .optional()
                .map_err(|e| e.to_string())?;

            if let Some((resets_at, plan_type, captured_at)) = latest {
                conn.execute(
                    "UPDATE accounts
                     SET weekly_anchor = ?1,
                         plan_type = COALESCE(plan_type, ?2),
                         last_seen_at = COALESCE(last_seen_at, ?3)
                     WHERE id = ?4",
                    params![resets_at, plan_type, captured_at, id],
                )
                .map_err(|e| e.to_string())?;
            }
        }
        Ok(())
    }

    pub fn repair_mixed_accounts(&self) -> Result<Vec<Account>, String> {
        let mut conn = self.conn.lock().map_err(|e| e.to_string())?;
        Self::repair_mixed_unexpired_codex_accounts(&mut conn)
    }

    fn repair_mixed_unexpired_codex_accounts(
        conn: &mut Connection,
    ) -> Result<Vec<Account>, String> {
        #[derive(Clone)]
        struct AnchorCluster {
            anchor: i64,
            first_captured_norm: String,
            last_captured_norm: String,
            plan_type: Option<String>,
            weekly_ids: Vec<i64>,
            captured_pairs: HashSet<(String, Option<String>)>,
        }

        let now_unix = Utc::now().timestamp();
        let ignored_raw: Option<String> = conn
            .query_row(
                "SELECT value FROM settings WHERE key = 'ignored_codex_anchors'",
                [],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;
        let ignored_anchors: Vec<IgnoredAnchor> = ignored_raw
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default();

        let accounts: Vec<Account> = {
            let mut stmt = conn
                .prepare(
                    "SELECT id, label, provider, source, path, color, created_at,
                            weekly_anchor, plan_type, last_seen_at, auto_label, codex_account_id
                     FROM accounts ORDER BY created_at ASC",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map([], Self::row_to_account)
                .map_err(|e| e.to_string())?;
            rows.collect::<Result<Vec<_>, _>>()
                .map_err(|e| e.to_string())?
        };

        let mut total_account_count = accounts.len();
        let mut codex_ordinal = accounts.iter().filter(|a| a.provider == "codex").count();
        let mut sibling_anchors: Vec<(String, String, Option<i64>)> = accounts
            .iter()
            .filter(|a| a.provider == "codex" && a.source == "codex_home")
            .filter_map(|a| {
                let p = a.path.as_deref()?.trim();
                if p.is_empty() {
                    return None;
                }
                Some((normalize_path_key(Path::new(p)), a.id.clone(), a.weekly_anchor))
            })
            .collect();

        let mut created_accounts = Vec::new();

        for acc in &accounts {
            if acc.provider != "codex"
                || acc.source != "codex_home"
                || acc.codex_account_id.is_some()
            {
                continue;
            }
            let Some(base_path) = acc.path.as_deref().map(str::trim).filter(|s| !s.is_empty())
            else {
                continue;
            };
            let norm_path = normalize_path_key(Path::new(base_path));

            let rows: Vec<(i64, String, i64, Option<String>, Option<String>)> = {
                let mut stmt = conn
                    .prepare(
                        "SELECT id, captured_at, resets_at, plan_type, source_file
                         FROM snapshots
                         WHERE account_id = ?1 AND window = 'weekly' AND resets_at > ?2
                         ORDER BY captured_at ASC, id ASC",
                    )
                    .map_err(|e| e.to_string())?;
                let mapped = stmt
                    .query_map(params![acc.id, now_unix], |row| {
                        Ok((
                            row.get(0)?,
                            row.get(1)?,
                            row.get(2)?,
                            row.get(3)?,
                            row.get(4)?,
                        ))
                    })
                    .map_err(|e| e.to_string())?;
                mapped
                    .collect::<Result<Vec<_>, _>>()
                    .map_err(|e| e.to_string())?
            };

            let mut clusters: Vec<AnchorCluster> = Vec::new();
            for (snap_id, captured_at, resets_at, plan_type, source_file) in rows {
                let cap_norm = normalize_utc_iso(&captured_at);
                if let Some(c) = clusters
                    .iter_mut()
                    .find(|c| (c.anchor - resets_at).abs() <= ANCHOR_TOLERANCE_SECS)
                {
                    c.anchor = resets_at;
                    if cap_norm < c.first_captured_norm {
                        c.first_captured_norm = cap_norm.clone();
                    }
                    if cap_norm >= c.last_captured_norm {
                        c.last_captured_norm = cap_norm;
                    }
                    if plan_type.is_some() {
                        c.plan_type = plan_type;
                    }
                    c.weekly_ids.push(snap_id);
                    c.captured_pairs.insert((captured_at, source_file));
                } else {
                    let mut pairs = HashSet::new();
                    pairs.insert((captured_at, source_file));
                    clusters.push(AnchorCluster {
                        anchor: resets_at,
                        first_captured_norm: cap_norm.clone(),
                        last_captured_norm: cap_norm,
                        plan_type,
                        weekly_ids: vec![snap_id],
                        captured_pairs: pairs,
                    });
                }
            }

            if clusters.len() < 2 {
                continue;
            }

            let norm_created = normalize_utc_iso(&acc.created_at);
            let primary_idx = clusters
                .iter()
                .enumerate()
                .filter(|(_, c)| {
                    c.last_captured_norm <= norm_created || c.first_captured_norm <= norm_created
                })
                .max_by(|(_, a), (_, b)| a.last_captured_norm.cmp(&b.last_captured_norm))
                .map(|(idx, _)| idx)
                .unwrap_or_else(|| {
                    clusters
                        .iter()
                        .enumerate()
                        .min_by(|(_, a), (_, b)| a.first_captured_norm.cmp(&b.first_captured_norm))
                        .map(|(idx, _)| idx)
                        .unwrap_or(0)
                });

            let primary = &clusters[primary_idx];
            conn.execute(
                "UPDATE accounts
                 SET weekly_anchor = ?1,
                     plan_type = COALESCE(?2, plan_type),
                     last_seen_at = ?3
                 WHERE id = ?4",
                params![
                    primary.anchor,
                    primary.plan_type,
                    primary.last_captured_norm,
                    acc.id
                ],
            )
            .map_err(|e| e.to_string())?;

            for entry in &mut sibling_anchors {
                if entry.1 == acc.id {
                    entry.2 = Some(primary.anchor);
                }
            }

            let mut foreign: Vec<AnchorCluster> = clusters
                .into_iter()
                .enumerate()
                .filter(|(idx, _)| *idx != primary_idx)
                .map(|(_, c)| c)
                .collect();
            foreign.sort_by(|a, b| b.last_captured_norm.cmp(&a.last_captured_norm));

            for cluster in foreign {
                let is_ignored = ignored_anchors.iter().any(|ig| {
                    ig.path == norm_path && (ig.anchor - cluster.anchor).abs() <= ANCHOR_TOLERANCE_SECS
                });
                if is_ignored {
                    continue;
                }

                let existing_sibling_id = sibling_anchors
                    .iter()
                    .find(|(p, sid, anchor)| {
                        p == &norm_path
                            && sid != &acc.id
                            && anchor
                                .map(|a| (a - cluster.anchor).abs() <= ANCHOR_TOLERANCE_SECS)
                                .unwrap_or(false)
                    })
                    .map(|(_, sid, _)| sid.clone());

                let target_id = if let Some(sid) = existing_sibling_id {
                    sid
                } else {
                    let new_id = Uuid::new_v4().to_string();
                    let created_at = Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true);
                    let color = AUTO_PALETTE[total_account_count % AUTO_PALETTE.len()].to_string();
                    total_account_count += 1;
                    codex_ordinal += 1;
                    let label = make_auto_label(
                        cluster.plan_type.as_deref(),
                        codex_ordinal,
                        Some(cluster.anchor),
                    );

                    conn.execute(
                        "INSERT INTO accounts
                         (id, label, provider, source, path, color, created_at, weekly_anchor, plan_type, last_seen_at, auto_label)
                         VALUES (?1, ?2, 'codex', 'codex_home', ?3, ?4, ?5, ?6, ?7, ?8, 1)",
                        params![
                            new_id,
                            label,
                            base_path,
                            color,
                            created_at,
                            cluster.anchor,
                            cluster.plan_type,
                            cluster.last_captured_norm
                        ],
                    )
                    .map_err(|e| e.to_string())?;

                    sibling_anchors.push((norm_path.clone(), new_id.clone(), Some(cluster.anchor)));
                    created_accounts.push(Account {
                        id: new_id.clone(),
                        label,
                        provider: "codex".to_string(),
                        source: "codex_home".to_string(),
                        path: Some(base_path.to_string()),
                        color,
                        created_at,
                        weekly_anchor: Some(cluster.anchor),
                        plan_type: cluster.plan_type.clone(),
                        last_seen_at: Some(cluster.last_captured_norm.clone()),
                        auto_label: true,
                        codex_account_id: None,
                    });
                    new_id
                };

                let tx = conn.transaction().map_err(|e| e.to_string())?;
                for snap_id in &cluster.weekly_ids {
                    tx.execute(
                        "UPDATE OR IGNORE snapshots SET account_id = ?1 WHERE id = ?2",
                        params![target_id, snap_id],
                    )
                    .map_err(|e| e.to_string())?;
                    tx.execute(
                        "DELETE FROM snapshots WHERE id = ?1 AND account_id = ?2",
                        params![snap_id, acc.id],
                    )
                    .map_err(|e| e.to_string())?;
                }
                for (cap_at, src_file) in &cluster.captured_pairs {
                    tx.execute(
                        "UPDATE OR IGNORE snapshots
                         SET account_id = ?1
                         WHERE account_id = ?2 AND window = '5h' AND captured_at = ?3 AND source_file IS ?4",
                        params![target_id, acc.id, cap_at, src_file],
                    )
                    .map_err(|e| e.to_string())?;
                    tx.execute(
                        "DELETE FROM snapshots
                         WHERE account_id = ?1 AND window = '5h' AND captured_at = ?2 AND source_file IS ?3",
                        params![acc.id, cap_at, src_file],
                    )
                    .map_err(|e| e.to_string())?;
                }
                tx.execute(
                    "UPDATE accounts
                     SET weekly_anchor = COALESCE(weekly_anchor, ?1),
                         plan_type = COALESCE(?2, plan_type),
                         last_seen_at = CASE
                             WHEN last_seen_at IS NULL OR last_seen_at < ?3 THEN ?3
                             ELSE last_seen_at
                         END
                     WHERE id = ?4",
                    params![
                        cluster.anchor,
                        cluster.plan_type,
                        cluster.last_captured_norm,
                        target_id
                    ],
                )
                .map_err(|e| e.to_string())?;
                tx.commit().map_err(|e| e.to_string())?;
            }
        }

        Ok(created_accounts)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::account_router::{route_record, KnownIdentity, RouteDecision};
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_db_path(name: &str) -> std::path::PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        std::env::temp_dir()
            .join(format!("quota_pulse_db_test_{name}_{nanos}"))
            .join("test.db")
    }

    #[test]
    fn backfills_weekly_anchor_for_legacy_account_without_anchor() {
        let db_path = temp_db_path("backfill");
        let anchor_old = Utc::now().timestamp() + 300_000;
        let anchor_new = anchor_old + 50_000;
        let acc_id: String;

        {
            let db = DbState::open(&db_path).unwrap();
            let acc = db
                .add_account(
                    "Legacy User".to_string(),
                    "codex".to_string(),
                    "codex_home".to_string(),
                    Some(r"C:\Users\test\.codex".to_string()),
                    "#6366F1".to_string(),
                )
                .unwrap();
            acc_id = acc.id.clone();

            db.insert_synced_snapshot(
                &acc_id,
                "2026-11-26T16:36:37.337Z",
                "weekly",
                14.0,
                anchor_old,
                Some("plus"),
                "rollout-old.jsonl",
            )
            .unwrap();
        }

        // Re-open DB simulating app upgrade migration
        let reopened = DbState::open(&db_path).unwrap();
        let accounts = reopened.list_accounts().unwrap();
        assert_eq!(accounts.len(), 1);
        assert_eq!(accounts[0].weekly_anchor, Some(anchor_old));
        assert_eq!(accounts[0].plan_type.as_deref(), Some("plus"));

        let known = vec![KnownIdentity {
            account_id: accounts[0].id.clone(),
            weekly_anchor: accounts[0].weekly_anchor,
            last_seen_unix: 1_795_000_000,
            codex_account_id: accounts[0].codex_account_id.clone(),
        }];
        let decision = route_record(
            &known,
            Some(anchor_new),
            None,
            false,
            Utc::now().timestamp(),
            Some(&accounts[0].id),
            &[],
        );
        assert_eq!(
            decision,
            RouteDecision::NewAccount {
                anchor: anchor_new,
                codex_account_id: None,
            }
        );

        let _ = std::fs::remove_dir_all(db_path.parent().unwrap());
    }

    #[test]
    fn repairs_mixed_unexpired_codex_accounts_preserving_created_at_owner() {
        let db_path = temp_db_path("repair");
        let now = Utc::now().timestamp();
        let anchor1 = now + 200_000; // Nov 24-26 first cycle
        let anchor2 = now + 450_000; // Nov 26 active cycle at card creation
        let anchor3 = now + 500_000; // Nov 28 new account logged in later
        let acc_id: String;

        {
            let db = DbState::open(&db_path).unwrap();
            let conn = db.conn.lock().unwrap();
            acc_id = Uuid::new_v4().to_string();
            conn.execute(
                "INSERT INTO accounts (id, label, provider, source, path, color, created_at, weekly_anchor)
                 VALUES (?1, 'nvhoang011199@gmail.com', 'codex', 'codex_home', 'C:\\Users\\hoang\\.codex', '#6366F1', '2026-11-26T16:50:54.147952400+00:00', ?2)",
                params![acc_id, anchor3],
            )
            .unwrap();
            drop(conn);

            for (ts, w_pct, h_pct, anchor, src) in [
                ("2026-11-25T10:00:00.000Z", 50.0, 20.0, anchor1, "f1.jsonl"),
                ("2026-11-26T15:00:00.000Z", 12.0, 45.0, anchor2, "f2.jsonl"),
                ("2026-11-26T16:36:37.337Z", 14.0, 89.0, anchor2, "f2.jsonl"),
                ("2026-11-28T06:40:14.071Z", 2.0, 0.0, anchor3, "f3.jsonl"),
            ] {
                db.insert_synced_snapshot(&acc_id, ts, "weekly", w_pct, anchor, Some("plus"), src)
                    .unwrap();
                db.insert_synced_snapshot(&acc_id, ts, "5h", h_pct, now + 18000, Some("plus"), src)
                    .unwrap();
            }
        }

        let reopened = DbState::open(&db_path).unwrap();
        let statuses = reopened.get_latest_statuses().unwrap();
        assert_eq!(statuses.len(), 3);

        let orig = statuses
            .iter()
            .find(|s| s.account.id == acc_id)
            .expect("original account preserved");
        assert_eq!(orig.account.label, "nvhoang011199@gmail.com");
        assert_eq!(orig.account.weekly_anchor, Some(anchor2));
        assert_eq!(orig.window_weekly.as_ref().unwrap().used_percent, 14.0);
        assert_eq!(orig.window_5h.as_ref().unwrap().used_percent, 89.0);

        let split_new = statuses
            .iter()
            .find(|s| s.account.weekly_anchor == Some(anchor3))
            .expect("new account split");
        assert_ne!(split_new.account.id, acc_id);
        assert_eq!(split_new.window_weekly.as_ref().unwrap().used_percent, 2.0);
        assert_eq!(split_new.window_5h.as_ref().unwrap().used_percent, 0.0);

        // Idempotent when called again
        let second = reopened.repair_mixed_accounts().unwrap();
        assert!(second.is_empty());

        // Ignored anchor is not recreated
        let db_path_ig = temp_db_path("repair_ignored");
        {
            let db = DbState::open(&db_path_ig).unwrap();
            let acc = db
                .add_account(
                    "Main".to_string(),
                    "codex".to_string(),
                    "codex_home".to_string(),
                    Some(r"C:\Users\hoang\.codex".to_string()),
                    "#6366F1".to_string(),
                )
                .unwrap();
            {
                let conn = db.conn.lock().unwrap();
                conn.execute(
                    "UPDATE accounts SET created_at = '2026-11-26T11:00:00.000Z' WHERE id = ?1",
                    params![acc.id],
                )
                .unwrap();
            }
            db.insert_synced_snapshot(&acc.id, "2026-11-26T10:00:00.000Z", "weekly", 10.0, anchor1, Some("plus"), "a.jsonl").unwrap();
            db.insert_synced_snapshot(&acc.id, "2026-11-26T12:00:00.000Z", "weekly", 2.0, anchor3, Some("plus"), "b.jsonl").unwrap();
            db.set_json_setting(
                "ignored_codex_anchors",
                &vec![IgnoredAnchor {
                    path: r"c:\users\hoang\.codex".to_string(),
                    anchor: anchor3,
                }],
            )
            .unwrap();
        }
        let reopened_ig = DbState::open(&db_path_ig).unwrap();
        assert_eq!(reopened_ig.list_accounts().unwrap().len(), 1);

        let _ = std::fs::remove_dir_all(db_path.parent().unwrap());
        let _ = std::fs::remove_dir_all(db_path_ig.parent().unwrap());
    }

    #[test]
    fn fetch_latest_window_ignores_one_second_resets_at_jitter() {
        let db_path = temp_db_path("jitter");
        let db = DbState::open(&db_path).unwrap();
        let acc = db
            .add_account(
                "Jitter User".to_string(),
                "codex".to_string(),
                "codex_home".to_string(),
                Some(r"C:\Users\test\.codex".to_string()),
                "#6366F1".to_string(),
            )
            .unwrap();

        let base_reset = 1_796_309_075;
        // Older snapshot had +1s jitter in resets_at and 11% used
        db.insert_synced_snapshot(
            &acc.id,
            "2026-11-26T15:05:14.534Z",
            "weekly",
            11.0,
            base_reset + 1,
            Some("plus"),
            "f1.jsonl",
        )
        .unwrap();
        // Newer snapshot has base_reset (1s smaller) and 14% used
        db.insert_synced_snapshot(
            &acc.id,
            "2026-11-26T16:36:59.417Z",
            "weekly",
            14.0,
            base_reset,
            Some("plus"),
            "f1.jsonl",
        )
        .unwrap();

        let statuses = db.get_latest_statuses().unwrap();
        let w = statuses[0].window_weekly.as_ref().unwrap();
        assert_eq!(w.used_percent, 14.0);
        assert_eq!(w.resets_at, base_reset);

        // Genuinely newer cycle (+5h = +18000s) still wins even if captured_at is earlier (clock skew)
        db.insert_synced_snapshot(
            &acc.id,
            "2026-11-26T16:00:00.000Z",
            "weekly",
            2.0,
            base_reset + 18_000,
            Some("plus"),
            "f2.jsonl",
        )
        .unwrap();
        let statuses2 = db.get_latest_statuses().unwrap();
        let w2 = statuses2[0].window_weekly.as_ref().unwrap();
        assert_eq!(w2.used_percent, 2.0);
        assert_eq!(w2.resets_at, base_reset + 18_000);

        let _ = std::fs::remove_dir_all(db_path.parent().unwrap());
    }

    #[test]
    fn repair_mixed_accounts_skips_account_with_codex_account_id() {
        let db_path = temp_db_path("repair_skips_cid");
        let now = Utc::now().timestamp();
        let anchor_old = now + 200_000;
        let anchor_new = now + 500_000;

        let db = DbState::open(&db_path).unwrap();
        let acc = db
            .add_account(
                "Anhduyy1212@gmail.com".to_string(),
                "codex".to_string(),
                "codex_home".to_string(),
                Some(r"C:\Users\hoang\.codex".to_string()),
                "#F59E0B".to_string(),
            )
            .unwrap();
        db.set_account_identity(
            &acc.id,
            Some(anchor_new),
            Some("plus".to_string()),
            None,
            Some("cid-anhduy".to_string()),
        )
        .unwrap();

        // Simulate multiple unexpired weekly anchors in history due to early global resets
        db.insert_synced_snapshot(
            &acc.id,
            "2026-12-01T10:00:00.000Z",
            "weekly",
            40.0,
            anchor_old,
            Some("plus"),
            "f1.jsonl",
        )
        .unwrap();
        db.insert_synced_snapshot(
            &acc.id,
            "2026-12-03T10:00:00.000Z",
            "weekly",
            12.0,
            anchor_new,
            Some("plus"),
            "f2.jsonl",
        )
        .unwrap();

        let created = db.repair_mixed_accounts().unwrap();
        assert!(created.is_empty());

        let accounts = db.list_accounts().unwrap();
        assert_eq!(accounts.len(), 1);
        assert_eq!(accounts[0].weekly_anchor, Some(anchor_new));

        let _ = std::fs::remove_dir_all(db_path.parent().unwrap());
    }
}
