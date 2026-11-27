use chrono::{Datelike, DateTime, Local, TimeZone, Weekday};
use std::path::Path;

pub const ANCHOR_TOLERANCE_SECS: i64 = 900;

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
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RouteDecision {
    Existing {
        account_id: String,
        new_anchor: Option<i64>,
    },
    NewAccount {
        anchor: i64,
    },
    Ignore,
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
    captured_unix: i64,
    active_id: Option<&str>,
    ignored_anchors: &[i64],
) -> RouteDecision {
    let all_refs: Vec<&KnownIdentity> = known.iter().collect();

    let Some(w) = weekly_resets_at else {
        let account_id = pick_preferred(&all_refs, active_id).unwrap_or_default();
        return RouteDecision::Existing {
            account_id,
            new_anchor: None,
        };
    };

    // 2. Match existing account whose weekly anchor is within tolerance
    let matching: Vec<&KnownIdentity> = known
        .iter()
        .filter(|k| {
            k.weekly_anchor
                .map(|a| (a - w).abs() <= ANCHOR_TOLERANCE_SECS)
                .unwrap_or(false)
        })
        .collect();
    if let Some(account_id) = pick_preferred(&matching, active_id) {
        return RouteDecision::Existing {
            account_id,
            new_anchor: Some(w),
        };
    }

    // 3. Adopt existing account that has no anchor yet
    let unanchored: Vec<&KnownIdentity> =
        known.iter().filter(|k| k.weekly_anchor.is_none()).collect();
    if let Some(account_id) = pick_preferred(&unanchored, active_id) {
        return RouteDecision::Existing {
            account_id,
            new_anchor: Some(w),
        };
    }

    // 4. Natural weekly rollover: an account whose previous anchor has expired
    let rolled_over: Vec<&KnownIdentity> = known
        .iter()
        .filter(|k| {
            k.weekly_anchor
                .map(|a| a + ANCHOR_TOLERANCE_SECS <= captured_unix && w > a)
                .unwrap_or(false)
        })
        .collect();
    if let Some(account_id) = pick_preferred(&rolled_over, active_id) {
        return RouteDecision::Existing {
            account_id,
            new_anchor: Some(w),
        };
    }

    // 5. Explicitly deleted/ignored anchor for this CODEX_HOME
    if ignored_anchors
        .iter()
        .any(|&ig| (ig - w).abs() <= ANCHOR_TOLERANCE_SECS)
    {
        return RouteDecision::Ignore;
    }

    // 6. Distinct unexpired weekly anchor -> split into a new account card
    RouteDecision::NewAccount { anchor: w }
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
        }
    }

    #[test]
    fn same_anchor_routes_to_existing() {
        let known = vec![id("acc-1", Some(2_000_000), 1_000_000)];
        let d = route_record(&known, Some(2_000_000), 1_500_000, Some("acc-1"), &[]);
        assert_eq!(
            d,
            RouteDecision::Existing {
                account_id: "acc-1".to_string(),
                new_anchor: Some(2_000_000)
            }
        );
    }

    #[test]
    fn jitter_within_tolerance_routes_to_existing() {
        let known = vec![id("acc-1", Some(2_000_000), 1_000_000)];
        let d = route_record(&known, Some(2_000_300), 1_500_000, Some("acc-1"), &[]);
        assert_eq!(
            d,
            RouteDecision::Existing {
                account_id: "acc-1".to_string(),
                new_anchor: Some(2_000_300)
            }
        );
    }

    #[test]
    fn different_unexpired_anchor_creates_new_account() {
        let known = vec![id("acc-1", Some(2_000_000), 1_000_000)];
        let d = route_record(&known, Some(2_100_000), 1_500_000, Some("acc-1"), &[]);
        assert_eq!(d, RouteDecision::NewAccount { anchor: 2_100_000 });
    }

    #[test]
    fn expired_anchor_rollover_updates_existing() {
        let known = vec![id("acc-1", Some(2_000_000), 1_900_000)];
        let d = route_record(&known, Some(2_604_800), 2_002_000, Some("acc-1"), &[]);
        assert_eq!(
            d,
            RouteDecision::Existing {
                account_id: "acc-1".to_string(),
                new_anchor: Some(2_604_800)
            }
        );
    }

    #[test]
    fn none_weekly_routes_to_active_account() {
        let known = vec![
            id("acc-1", Some(2_000_000), 1_000_000),
            id("acc-2", Some(2_100_000), 1_200_000),
        ];
        let d = route_record(&known, None, 1_500_000, Some("acc-2"), &[]);
        assert_eq!(
            d,
            RouteDecision::Existing {
                account_id: "acc-2".to_string(),
                new_anchor: None
            }
        );
    }

    #[test]
    fn null_anchor_is_adopted() {
        let known = vec![id("acc-1", None, 1_000_000)];
        let d = route_record(&known, Some(2_000_000), 1_500_000, Some("acc-1"), &[]);
        assert_eq!(
            d,
            RouteDecision::Existing {
                account_id: "acc-1".to_string(),
                new_anchor: Some(2_000_000)
            }
        );
    }

    #[test]
    fn ignored_anchor_is_ignored() {
        let known = vec![id("acc-1", Some(2_000_000), 1_000_000)];
        let d = route_record(
            &known,
            Some(2_200_200),
            1_500_000,
            Some("acc-1"),
            &[2_200_000],
        );
        assert_eq!(d, RouteDecision::Ignore);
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
