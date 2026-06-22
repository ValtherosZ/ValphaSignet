//! NYSE market-hours awareness.
//!
//! Used by `/cron/*` endpoints to short-circuit on weekends/holidays and by
//! [`crate::cache`] to size per-entry TTL (15s while open, 6h while closed).
//!
//! Definition of "open": Mon–Fri, 09:30–16:00 US/Eastern, **ignoring NYSE
//! holidays**. Holidays (full closures + early-close days like Christmas Eve)
//! are intentionally deferred — first pass is "best effort". The cron will
//! run on holidays, hit the cache, see fresh data from the prior session
//! close, and upsert nothing — so the only cost is a few wasted fetches
//! per holiday.

use chrono::{DateTime, Datelike, NaiveDateTime, TimeZone, Timelike, Utc, Weekday};
use chrono_tz::America::New_York;

/// Market open time, in minutes from midnight ET (09:30).
pub const MARKET_OPEN_MIN: u32 = 9 * 60 + 30;

/// Market close time, in minutes from midnight ET (16:00).
pub const MARKET_CLOSE_MIN: u32 = 16 * 60;

/// Returns `true` if the given UTC instant falls inside the regular NYSE
/// session (Mon–Fri, 09:30–16:00 US/Eastern, ignoring holidays).
///
/// `chrono_tz::America::New_York` correctly handles DST transitions, so no
/// manual offset math is needed — convert UTC → Eastern, then check weekday
/// and minute-of-day.
pub fn is_open_at(instant: DateTime<Utc>) -> bool {
    let eastern: DateTime<chrono_tz::Tz> = New_York.from_utc_datetime(&instant.naive_utc());
    if matches!(eastern.weekday(), Weekday::Sat | Weekday::Sun) {
        return false;
    }
    let minutes = eastern.num_seconds_from_midnight() / 60;
    (MARKET_OPEN_MIN..=MARKET_CLOSE_MIN).contains(&minutes)
}

/// Convenience wrapper: "is the market open right now?"
pub fn is_open() -> bool {
    is_open_at(Utc::now())
}

/// Returns `Some((open_at, close_at))` for the NYSE session containing or
/// preceding the given instant, in ET. Useful for the cron's skip-message
/// telemetry ("market closed; next session at …"). `None` if the instant is
/// on a weekend (no preceding business-day session to anchor to).
pub fn last_or_current_session(
    instant: DateTime<Utc>,
) -> Option<(DateTime<chrono_tz::Tz>, DateTime<chrono_tz::Tz>)> {
    let eastern = New_York.from_utc_datetime(&instant.naive_utc());

    // Walk back at most 3 days to find the most recent weekday (handles
    // Sunday → previous Friday, Monday morning → previous Friday before
    // 09:30, etc.).
    let mut probe = eastern.date_naive();
    for _ in 0..4 {
        let wd = probe.weekday();
        if !matches!(wd, Weekday::Sat | Weekday::Sun) {
            // Build 09:30 and 16:00 ET for this weekday.
            let open_ndt = NaiveDateTime::new(
                probe,
                chrono::NaiveTime::from_hms_opt(9, 30, 0)?,
            );
            let close_ndt = NaiveDateTime::new(
                probe,
                chrono::NaiveTime::from_hms_opt(16, 0, 0)?,
            );
            let open_et: DateTime<chrono_tz::Tz> = New_York.from_local_datetime(&open_ndt).single()?;
            let close_et: DateTime<chrono_tz::Tz> = New_York.from_local_datetime(&close_ndt).single()?;
            return Some((open_et, close_et));
        }
        probe = probe.pred_opt()?;
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Helper: build a UTC instant from `(Y, M, D, h, m)`. Panics on invalid
    /// input — only used in tests with literal constants.
    fn utc(y: i32, m: u32, d: u32, h: u32, min: u32) -> DateTime<Utc> {
        Utc.from_utc_datetime(&NaiveDateTime::new(
            chrono::NaiveDate::from_ymd_opt(y, m, d).expect("valid date"),
            chrono::NaiveTime::from_hms_opt(h, min, 0).expect("valid time"),
        ))
    }

    #[test]
    fn weekday_during_session_is_open() {
        // Wednesday 2024-06-05 15:00 UTC = 11:00 EDT (summer, DST active).
        let t = utc(2024, 6, 5, 15, 0);
        assert!(is_open_at(t), "Wednesday 11:00 ET should be open");
    }

    #[test]
    fn weekday_before_session_is_closed() {
        // Wednesday 2024-06-05 12:00 UTC = 08:00 EDT (before 09:30).
        let t = utc(2024, 6, 5, 12, 0);
        assert!(!is_open_at(t), "Wednesday 08:00 ET should be closed");
    }

    #[test]
    fn weekday_after_session_is_closed() {
        // Wednesday 2024-06-05 21:00 UTC = 17:00 EDT (after 16:00).
        let t = utc(2024, 6, 5, 21, 0);
        assert!(!is_open_at(t), "Wednesday 17:00 ET should be closed");
    }

    #[test]
    fn saturday_is_closed() {
        // Saturday 2024-06-08 17:00 UTC = 13:00 EDT (during would-be hours).
        let t = utc(2024, 6, 8, 17, 0);
        assert!(!is_open_at(t), "Saturday should always be closed");
    }

    #[test]
    fn sunday_is_closed() {
        // Sunday 2024-06-09 17:00 UTC = 13:00 EDT.
        let t = utc(2024, 6, 9, 17, 0);
        assert!(!is_open_at(t), "Sunday should always be closed");
    }

    #[test]
    fn dst_winter_offset_correct() {
        // Wednesday 2024-01-10 15:00 UTC = 10:00 EST (winter, no DST).
        let t = utc(2024, 1, 10, 15, 0);
        assert!(is_open_at(t), "Wednesday 10:00 ET should be open");

        // 14:30 UTC = 09:30 EST (exactly market open — edge case inclusive).
        let t_edge = utc(2024, 1, 10, 14, 30);
        assert!(is_open_at(t_edge), "Wednesday 09:30 ET should be open (inclusive)");

        // 21:00 UTC = 16:00 EST (exactly market close — inclusive).
        let t_close = utc(2024, 1, 10, 21, 0);
        assert!(is_open_at(t_close), "Wednesday 16:00 ET should be open (inclusive)");

        // 21:01 UTC = 16:01 EST (just past close).
        let t_past = utc(2024, 1, 10, 21, 1);
        assert!(!is_open_at(t_past), "Wednesday 16:01 ET should be closed");
    }
}
