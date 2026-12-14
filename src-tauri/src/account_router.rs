use chrono::{Datelike, DateTime, Local, TimeZone, Weekday};
use std::path::Path;

pub const ANCHOR_TOLERANCE_SECS: i64 = 900;
pub const FRESH_SESSION_WINDOW_SECS: i64 = 120;

pub fn is_fresh_non_forked(
    created_unix: Option<i64>,
    is_forked: bool,
    captured_unix: i64,
) -> bool {
    !is_forked
        && created_unix
            .map(|t| captured_unix >= t - 60 && captured_unix - t <= FRESH_SESSION_WINDOW_SECS)
            .unwrap_or(false)
}

pub fn normalize_path_key(path: &Path) -> String {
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

#[derive(Debug, Clone)]
pub struct KnownIdentity {
    pub account_id: String,
    pub weekly_anchor: Option<i64>,
    pub last_seen_unix: i64,
    pub codex_account_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RouteDecision {
    Existing {
        account_id: String,
        new_anchor: Option<i64>,
        bind_codex_account_id: Option<String>,
    },
    NewAccount {
        anchor: i64,
        codex_account_id: Option<String>,
    },
    Ignore,
}

fn cid_owned_by_other(known: &[KnownIdentity], cid: &str, except_id: &str) -> bool {
    known
        .iter()
        .any(|k| k.account_id != except_id && k.codex_account_id.as_deref() == Some(cid))
}

fn cid_owned_by_any(known: &[KnownIdentity], cid: &str) -> bool {
    known
        .iter()
        .any(|k| k.codex_account_id.as_deref() == Some(cid))
}

fn compute_bind_cid(
    known: &[KnownIdentity],
    target: &KnownIdentity,
    session_cid: Option<&str>,
) -> Option<String> {
    session_cid
        .filter(|cid| {
            target.codex_account_id.is_none()
                && !cid_owned_by_other(known, cid, &target.account_id)
        })
        .map(str::to_string)
}

fn pick_preferred(
    candidates: &[&KnownIdentity],
    active_id: Option<&str>,
) -> Option<String> {
    if let Some(active) = active_id {
        if candidates.iter().any(|c| c.account_id == active) {
            return Some(active.to_string());
        }
    }
    candidates
        .iter()
        .max_by_key(|c| c.last_seen_unix)
        .or_else(|| candidates.first())
        .map(|c| c.account_id.clone())
}

pub fn route_record(
    known: &[KnownIdentity],
    weekly_resets_at: Option<i64>,
    session_codex_account_id: Option<&str>,
    session_is_fresh_non_forked: bool,
    captured_unix: i64,
    active_id: Option<&str>,
    ignored_anchors: &[i64],
) -> RouteDecision {
    let all_refs: Vec<&KnownIdentity> = known.iter().collect();

    // 1. No weekly window in record -> route by session_codex_account_id or preferred active
    let Some(w) = weekly_resets_at else {
        if let Some(cid) = session_codex_account_id {
            if let Some(k) = known
                .iter()
                .find(|k| k.codex_account_id.as_deref() == Some(cid))
            {
                return RouteDecision::Existing {
                    account_id: k.account_id.clone(),
                    new_anchor: None,
                    bind_codex_account_id: None,
                };
            }
        }
        let account_id = pick_preferred(&all_refs, active_id).unwrap_or_default();
        return RouteDecision::Existing {
            account_id,
            new_anchor: None,
            bind_codex_account_id: None,
        };
    };

    // 1b. Identity-First: a fresh non-forked session with a known codex_account_id
    // belongs to its creator account unless another confirmed codex_account_id already owns
    // this exact unexpired anchor (e.g., rapid account switch within the fresh window).
    if session_is_fresh_non_forked {
        if let Some(cid) = session_codex_account_id {
            if let Some(k) = known
                .iter()
                .find(|k| k.codex_account_id.as_deref() == Some(cid))
            {
                let owned_by_other_confirmed_cid = known.iter().any(|other| {
                    other.account_id != k.account_id
                        && other.codex_account_id.is_some()
                        && other.codex_account_id.as_deref() != Some(cid)
                        && other
                            .weekly_anchor
                            .map(|a| {
                                a + ANCHOR_TOLERANCE_SECS > captured_unix
                                    && (a - w).abs() <= ANCHOR_TOLERANCE_SECS
                            })
                            .unwrap_or(false)
                });
                if !owned_by_other_confirmed_cid {
                    let next_anchor = match k.weekly_anchor {
                        Some(a) if w < a - ANCHOR_TOLERANCE_SECS => None,
                        _ => Some(w),
                    };
                    return RouteDecision::Existing {
                        account_id: k.account_id.clone(),
                        new_anchor: next_anchor,
                        bind_codex_account_id: None,
                    };
                }
            }
        }
    }

    // 2. Match existing account whose weekly anchor is within tolerance
    let matching: Vec<&KnownIdentity> = known
        .iter()
        .filter(|k| {
            k.weekly_anchor
                .map(|a| (a - w).abs() <= ANCHOR_TOLERANCE_SECS)
                .unwrap_or(false)
        })
        .collect();
    if !matching.is_empty() {
        let matching_cid: Vec<&KnownIdentity> = session_codex_account_id
            .map(|cid| {
                matching
                    .iter()
                    .copied()
                    .filter(|k| k.codex_account_id.as_deref() == Some(cid))
                    .collect()
            })
            .unwrap_or_default();
        let pool = if matching_cid.is_empty() {
            &matching
        } else {
            &matching_cid
        };
        if let Some(account_id) = pick_preferred(pool, active_id) {
            let bind_codex_account_id = pool
                .iter()
                .find(|k| k.account_id == account_id)
                .and_then(|chosen| compute_bind_cid(known, chosen, session_codex_account_id));
            return RouteDecision::Existing {
                account_id,
                new_anchor: Some(w),
                bind_codex_account_id,
            };
        }
    }

    // 3. Match by permanent codex_account_id:
    // - Fresh non-forked sessions already matched in Step 1b unless another confirmed cid owns `w`.
    // - Stale/resumed/forked threads in a multi-account setup must NEVER reassign a new weekly_anchor
    //   to an already-anchored account (even if its old anchor expired), because a different account
    //   may be resuming that old thread.
    let mut effective_cid = session_codex_account_id;
    if let Some(cid) = session_codex_account_id {
        if let Some(k) = known
            .iter()
            .find(|k| k.codex_account_id.as_deref() == Some(cid))
        {
            if session_is_fresh_non_forked {
                let next_anchor = match k.weekly_anchor {
                    Some(a) if w < a - ANCHOR_TOLERANCE_SECS => None,
                    _ => Some(w),
                };
                return RouteDecision::Existing {
                    account_id: k.account_id.clone(),
                    new_anchor: next_anchor,
                    bind_codex_account_id: None,
                };
            }
            if k.weekly_anchor.is_none() || known.len() == 1 {
                return RouteDecision::Existing {
                    account_id: k.account_id.clone(),
                    new_anchor: Some(w),
                    bind_codex_account_id: None,
                };
            }
            // Stale/resumed thread in multi-account setup -> ignore creator ID for fallback steps
            effective_cid = None;
        }
    }

    // 4. Adopt existing account that has no anchor yet
    let unanchored: Vec<&KnownIdentity> = known
        .iter()
        .filter(|k| {
            k.weekly_anchor.is_none()
                && (effective_cid.is_none()
                    || k.codex_account_id.is_none()
                    || k.codex_account_id.as_deref() == effective_cid)
        })
        .collect();
    if let Some(account_id) = pick_preferred(&unanchored, active_id) {
        let bind_codex_account_id = unanchored
            .iter()
            .find(|k| k.account_id == account_id)
            .and_then(|chosen| compute_bind_cid(known, chosen, effective_cid));
        return RouteDecision::Existing {
            account_id,
            new_anchor: Some(w),
            bind_codex_account_id,
        };
    }

    // 5. Natural weekly rollover: an account whose previous anchor has expired.
    // Never guess rollover onto a codex_account_id-bound account in a multi-account setup
    // when effective_cid is unknown or belongs to another thread creator.
    let rolled_over: Vec<&KnownIdentity> = known
        .iter()
        .filter(|k| {
            k.weekly_anchor
                .map(|a| a + ANCHOR_TOLERANCE_SECS <= captured_unix && w > a)
                .unwrap_or(false)
                && (k.codex_account_id.is_none()
                    || known.len() == 1
                    || (effective_cid.is_some() && k.codex_account_id.as_deref() == effective_cid))
                && (effective_cid.is_none()
                    || k.codex_account_id.is_none()
                    || k.codex_account_id.as_deref() == effective_cid)
        })
        .collect();
    if let Some(account_id) = pick_preferred(&rolled_over, active_id) {
        let bind_codex_account_id = rolled_over
            .iter()
            .find(|k| k.account_id == account_id)
            .and_then(|chosen| compute_bind_cid(known, chosen, effective_cid));
        return RouteDecision::Existing {
            account_id,
            new_anchor: Some(w),
            bind_codex_account_id,
        };
    }

    // 6. Explicitly deleted/ignored anchor for this CODEX_HOME
    if ignored_anchors
        .iter()
        .any(|&ig| (ig - w).abs() <= ANCHOR_TOLERANCE_SECS)
    {
        return RouteDecision::Ignore;
    }

    // 7. Distinct unexpired weekly anchor -> split into a new account card
    let codex_account_id = effective_cid
        .filter(|cid| !cid_owned_by_any(known, cid))
        .map(str::to_string);
    RouteDecision::NewAccount {
        anchor: w,
        codex_account_id,
    }
}

fn vietnamese_weekday(wd: Weekday) -> &'static str {
    match wd {
        Weekday::Mon => "T2",
        Weekday::Tue => "T3",
        Weekday::Wed => "T4",
        Weekday::Thu => "T5",
        Weekday::Fri => "T6",
        Weekday::Sat => "T7",
        Weekday::Sun => "CN",
    }
}

pub fn make_auto_label(plan: Option<&str>, ordinal: usize, anchor: Option<i64>) -> String {
    let base = match plan.map(str::trim).filter(|s| !s.is_empty()) {
        Some(p) => format!("Codex {} #{}", p.to_uppercase(), ordinal.max(1)),
        None => format!("Codex #{}", ordinal.max(1)),
    };

    if let Some(ts) = anchor {
        if let Some(dt_utc) = DateTime::from_timestamp(ts, 0) {
            let dt_local: DateTime<Local> = Local.from_utc_datetime(&dt_utc.naive_utc());
            let wd = vietnamese_weekday(dt_local.weekday());
            return format!("{base} · reset {wd} {}", dt_local.format("%H:%M"));
        }
    }

    base
}

#[cfg(test)]
mod tests {
    use super::*;

    fn id(account_id: &str, weekly_anchor: Option<i64>, last_seen_unix: i64) -> KnownIdentity {
        KnownIdentity {
            account_id: account_id.to_string(),
            weekly_anchor,
            last_seen_unix,
            codex_account_id: None,
        }
    }

    fn id_cid(
        account_id: &str,
        weekly_anchor: Option<i64>,
        last_seen_unix: i64,
        cid: &str,
    ) -> KnownIdentity {
        KnownIdentity {
            account_id: account_id.to_string(),
            weekly_anchor,
            last_seen_unix,
            codex_account_id: Some(cid.to_string()),
        }
    }

    #[test]
    fn same_anchor_routes_to_existing() {
        let known = vec![id("acc-1", Some(2_000_000), 1_000_000)];
        let d = route_record(&known, Some(2_000_000), None, false, 1_500_000, Some("acc-1"), &[]);
        assert_eq!(
            d,
            RouteDecision::Existing {
                account_id: "acc-1".to_string(),
                new_anchor: Some(2_000_000),
                bind_codex_account_id: None,
            }
        );
    }

    #[test]
    fn jitter_within_tolerance_routes_to_existing() {
        let known = vec![id("acc-1", Some(2_000_000), 1_000_000)];
        let d = route_record(
            &known,
            Some(2_000_300),
            Some("cid-1"),
            false,
            1_500_000,
            Some("acc-1"),
            &[],
        );
        assert_eq!(
            d,
            RouteDecision::Existing {
                account_id: "acc-1".to_string(),
                new_anchor: Some(2_000_300),
                bind_codex_account_id: Some("cid-1".to_string()),
            }
        );
    }

    #[test]
    fn different_unexpired_anchor_creates_new_account() {
        let known = vec![id("acc-1", Some(2_000_000), 1_000_000)];
        let d = route_record(
            &known,
            Some(2_100_000),
            Some("cid-2"),
            false,
            1_500_000,
            Some("acc-1"),
            &[],
        );
        assert_eq!(
            d,
            RouteDecision::NewAccount {
                anchor: 2_100_000,
                codex_account_id: Some("cid-2".to_string()),
            }
        );
    }

    #[test]
    fn expired_anchor_rollover_updates_existing() {
        let known = vec![id("acc-1", Some(2_000_000), 1_900_000)];
        let d = route_record(&known, Some(2_604_800), None, false, 2_002_000, Some("acc-1"), &[]);
        assert_eq!(
            d,
            RouteDecision::Existing {
                account_id: "acc-1".to_string(),
                new_anchor: Some(2_604_800),
                bind_codex_account_id: None,
            }
        );
    }

    #[test]
    fn none_weekly_routes_to_active_account() {
        let known = vec![
            id("acc-1", Some(2_000_000), 1_000_000),
            id("acc-2", Some(2_100_000), 1_200_000),
        ];
        let d = route_record(&known, None, None, false, 1_500_000, Some("acc-2"), &[]);
        assert_eq!(
            d,
            RouteDecision::Existing {
                account_id: "acc-2".to_string(),
                new_anchor: None,
                bind_codex_account_id: None,
            }
        );
    }

    #[test]
    fn null_anchor_is_adopted() {
        let known = vec![id("acc-1", None, 1_000_000)];
        let d = route_record(&known, Some(2_000_000), None, false, 1_500_000, Some("acc-1"), &[]);
        assert_eq!(
            d,
            RouteDecision::Existing {
                account_id: "acc-1".to_string(),
                new_anchor: Some(2_000_000),
                bind_codex_account_id: None,
            }
        );
    }

    #[test]
    fn ignored_anchor_is_ignored() {
        let known = vec![id("acc-1", Some(2_000_000), 1_000_000)];
        let d = route_record(
            &known,
            Some(2_200_200),
            None,
            false,
            1_500_000,
            Some("acc-1"),
            &[2_200_000],
        );
        assert_eq!(d, RouteDecision::Ignore);
    }

    #[test]
    fn resumed_thread_with_different_unexpired_anchor_does_not_steal_creator_id() {
        let known = vec![
            id_cid("acc-creator", Some(2_000_000), 1_000_000, "cid-creator"),
            id_cid("acc-other", Some(2_100_000), 1_100_000, "cid-other"),
        ];
        // A thread created by cid-creator is resumed under a 3rd account (unexpired anchor 2_250_000).
        let d = route_record(
            &known,
            Some(2_250_000),
            Some("cid-creator"),
            false,
            1_500_000,
            Some("acc-creator"),
            &[],
        );
        assert_eq!(
            d,
            RouteDecision::NewAccount {
                anchor: 2_250_000,
                codex_account_id: None,
            }
        );
    }

    #[test]
    fn same_codex_account_id_matches_across_weekly_rollover_with_multiple_accounts() {
        let known = vec![
            id_cid("acc-1", Some(2_000_000), 1_900_000, "cid-1"),
            id_cid("acc-2", Some(2_005_000), 1_950_000, "cid-2"),
        ];
        // Both anchors expired at 2_010_000; acc-2 was most recently active,
        // but new session belongs to cid-1 -> must route to acc-1.
        let d = route_record(
            &known,
            Some(2_604_800),
            Some("cid-1"),
            true,
            2_010_000,
            Some("acc-2"),
            &[],
        );
        assert_eq!(
            d,
            RouteDecision::Existing {
                account_id: "acc-1".to_string(),
                new_anchor: Some(2_604_800),
                bind_codex_account_id: None,
            }
        );
    }

    #[test]
    fn stale_forked_thread_of_expired_owner_does_not_hijack_expired_owner() {
        let known = vec![
            id_cid("acc-1", Some(2_000_000), 1_900_000, "cid-1"),
            id_cid("acc-2", Some(2_005_000), 1_950_000, "cid-2"),
        ];
        // Stale/forked thread originally created by cid-1, resumed under another account with anchor 2_604_800
        // after acc-1 expired -> must NOT assign 2_604_800 to acc-1 in Step 3 or Step 5.
        let d = route_record(
            &known,
            Some(2_604_800),
            Some("cid-1"),
            false,
            2_010_000,
            Some("acc-2"),
            &[],
        );
        assert_eq!(
            d,
            RouteDecision::NewAccount {
                anchor: 2_604_800,
                codex_account_id: None,
            }
        );
    }

    #[test]
    fn disambiguates_colliding_weekly_anchors_using_codex_account_id() {
        let known = vec![
            id_cid("acc-1", Some(2_000_000), 1_900_000, "cid-1"),
            id_cid("acc-2", Some(2_000_200), 1_950_000, "cid-2"),
        ];
        // Both accounts share nearly identical weekly reset timestamps; active_id is acc-2,
        // yet session_codex_account_id is cid-1 -> must pick acc-1.
        let d = route_record(
            &known,
            Some(2_000_100),
            Some("cid-1"),
            false,
            1_960_000,
            Some("acc-2"),
            &[],
        );
        assert_eq!(
            d,
            RouteDecision::Existing {
                account_id: "acc-1".to_string(),
                new_anchor: Some(2_000_100),
                bind_codex_account_id: None,
            }
        );
    }

    #[test]
    fn resumed_thread_does_not_hijack_other_expired_identified_account() {
        let known = vec![
            id_cid("acc-active", Some(2_500_000), 1_990_000, "cid-active"),
            id_cid("acc-expired", Some(1_900_000), 1_800_000, "cid-expired"),
        ];
        // Incoming record at captured_unix = 2_000_000 comes from a resumed thread forked from acc-active,
        // while acc-expired has an expired anchor -> must NOT hijack acc-expired in multi-account setup.
        let d = route_record(
            &known,
            Some(2_600_000),
            Some("cid-active"),
            false,
            2_000_000,
            Some("acc-active"),
            &[],
        );
        assert_eq!(
            d,
            RouteDecision::NewAccount {
                anchor: 2_600_000,
                codex_account_id: None,
            }
        );
    }

    #[test]
    fn fresh_non_forked_session_beats_unconfirmed_orphan_with_same_anchor() {
        let known = vec![
            id_cid("acc-real", Some(2_100_000), 1_900_000, "cid-real"),
            id("acc-orphan-or-wrong", Some(2_600_000), 1_990_000),
        ];
        // Even if another account (without cid) currently holds anchor 2_600_000,
        // a fresh non-forked session created by cid-real must route to acc-real.
        let d = route_record(
            &known,
            Some(2_600_000),
            Some("cid-real"),
            true,
            2_000_000,
            Some("acc-orphan-or-wrong"),
            &[],
        );
        assert_eq!(
            d,
            RouteDecision::Existing {
                account_id: "acc-real".to_string(),
                new_anchor: Some(2_600_000),
                bind_codex_account_id: None,
            }
        );
    }

    #[test]
    fn rapid_switch_within_fresh_window_respects_other_confirmed_cid_anchor() {
        let known = vec![
            id_cid("acc-a", Some(2_100_000), 1_900_000, "cid-a"),
            id_cid("acc-b", Some(2_600_000), 1_990_000, "cid-b"),
        ];
        // User started a fresh session under acc-a, then switched to acc-b within 10 minutes;
        // 2_600_000 is already owned by confirmed cid-b, so acc-a must not steal it.
        let d = route_record(
            &known,
            Some(2_600_000),
            Some("cid-a"),
            true,
            2_000_000,
            Some("acc-a"),
            &[],
        );
        assert_eq!(
            d,
            RouteDecision::Existing {
                account_id: "acc-b".to_string(),
                new_anchor: Some(2_600_000),
                bind_codex_account_id: None,
            }
        );
    }

    #[test]
    fn fresh_non_forked_session_routes_early_global_reset_to_existing_owner() {
        let known = vec![
            id_cid("acc-owner", Some(2_500_000), 1_900_000, "cid-owner"),
            id_cid("acc-other", Some(2_100_000), 1_950_000, "cid-other"),
        ];
        // Unexpired anchor 2_500_000 gets globally reset forward to 2_600_000 at captured_unix = 2_000_000.
        let d = route_record(
            &known,
            Some(2_600_000),
            Some("cid-owner"),
            true,
            2_000_000,
            Some("acc-other"),
            &[],
        );
        assert_eq!(
            d,
            RouteDecision::Existing {
                account_id: "acc-owner".to_string(),
                new_anchor: Some(2_600_000),
                bind_codex_account_id: None,
            }
        );
    }

    #[test]
    fn fresh_non_forked_historical_session_routes_to_owner_without_downgrading_anchor() {
        let known = vec![
            id_cid("acc-owner", Some(2_600_000), 2_000_000, "cid-owner"),
            id_cid("acc-other", Some(2_100_000), 1_950_000, "cid-other"),
        ];
        // Scanning an older historical file of cid-owner (anchor 1_900_000 < 2_600_000)
        // must route to acc-owner without downgrading weekly_anchor.
        let d = route_record(
            &known,
            Some(1_900_000),
            Some("cid-owner"),
            true,
            1_500_000,
            Some("acc-other"),
            &[],
        );
        assert_eq!(
            d,
            RouteDecision::Existing {
                account_id: "acc-owner".to_string(),
                new_anchor: None,
                bind_codex_account_id: None,
            }
        );
    }

    #[test]
    fn auto_label_format_contains_plan_ordinal_and_reset() {
        let label = make_auto_label(Some("plus"), 2, Some(1_796_309_075));
        assert!(label.contains("PLUS #2"), "got {label}");
        assert!(label.contains("reset"), "got {label}");

        let plain = make_auto_label(None, 3, None);
        assert_eq!(plain, "Codex #3");
    }
}
