//! Cron-triggered ingestion endpoints.
//!
//! Called by Vercel Cron on a market-hours schedule (see `vercel.json`).
//! Auth is `CRON_SECRET`-bearer (see [`crate::auth`]); the engine never
//! authenticates the end user — Clerk session validation happens in the
//! SvelteKit BFF for any user-triggered refresh path.
//!
//! Phase 2 ships `/cron/warm`. A `/cron/news` companion is deferred until
//! we add a `news_items` table — without persistence, fetching news in a
//! cron would discard the work immediately.

use std::collections::HashSet;
use std::time::Instant;

use axum::{extract::State, response::Json};
use chrono::{DateTime, Duration as ChronoDuration, Utc};

use crate::cache::TTL_OPEN_SECS;
use crate::domain::WarmResult;
use crate::error::EngineError;
use crate::state::SharedState;

/// Hardcoded warm-list. Matches the TS constant in `src/lib/server/warm.ts`
/// exactly so the engine can drop in as a replacement without behavior
/// drift. Phase 3 will make this DB-driven (distinct `symbol` from the
/// user `assets` table).
pub const WARM_SYMBOLS: &[&str] = &[
    "AAPL", "MSFT", "GOOGL", "AMZN", "NVDA", "META", "TSLA", "BRK.B",
];

/// `POST /cron/warm`
///
/// Refresh the in-process + Postgres caches for [`WARM_SYMBOLS`]. The flow
/// is read-through-with-fanout:
///
/// 1. **Market-hours gate** — short-circuit with `skipped: true` if the NYSE
///    is closed. Outside hours, quotes are static and the cache from the
///    prior session close is still valid.
/// 2. **Fresh read** — ask Postgres for symbols with `updated_at` newer than
///    the open-market TTL (15s). Anything fresh is left alone.
/// 3. **Missing fan-out** — for symbols NOT fresh, call Finnhub concurrently
///    (semaphore-bounded to 55, per-request 5s timeout).
/// 4. **Upsert + L1 fill** — persist new quotes to Postgres and seed moka.
///
/// Idempotent: running twice in quick succession hits the cache and does
/// zero Finnhub calls on the second run.
pub async fn warm(state: State<SharedState>) -> Result<Json<WarmResult>, EngineError> {
    let result = do_warm(&state, false).await?;
    Ok(Json(result))
}

/// Shared warm implementation. Returns the result without wrapping in
/// [`Json`] so other handlers (e.g. [`crate::routes::admin::refresh`]) can
/// compose it.
///
/// `force` bypasses the market-hours gate — used by manual admin triggers
/// where the operator explicitly wants a refresh outside regular hours
/// (e.g. testing, post-market patch deployment).
pub(crate) async fn do_warm(
    state: &SharedState,
    force: bool,
) -> Result<WarmResult, EngineError> {
    let start = Instant::now();
    let source = if force { "admin" } else { "cron" };

    // ----- Step 1: market-hours gate --------------------------------------
    if !force && !crate::market_hours::is_open() {
        let reason = "market_closed";
        tracing::debug!(reason, "cron/warm short-circuited");
        let result = WarmResult {
            ok: true,
            fresh: 0,
            failed: 0,
            ms: start.elapsed().as_millis() as u64,
            skipped: true,
            reason: Some(reason.into()),
        };
        log_run(state, source, &result).await;
        return Ok(result);
    }

    // ----- Step 2: DB pool must be wired ----------------------------------
    let db = state.db.as_ref().ok_or(EngineError::ServiceUnavailable {
        reason: "DATABASE_URL not configured",
    })?;

    // ----- Step 3: find stale symbols -------------------------------------
    // TTL cutoff mirrors the cache layer's open-market TTL. Anything in
    // Postgres younger than this is considered fresh and skipped.
    let cutoff: DateTime<Utc> = Utc::now() - ChronoDuration::seconds(TTL_OPEN_SECS as i64);
    let warm_vec: Vec<String> = WARM_SYMBOLS.iter().map(|s| (*s).to_string()).collect();

    let fresh_in_db = db.read_fresh(&warm_vec, cutoff).await?;
    let fresh_syms: HashSet<&str> = fresh_in_db.iter().map(|q| q.symbol.as_str()).collect();

    // Missing = warm-list symbols NOT in the fresh set.
    let missing: Vec<String> = WARM_SYMBOLS
        .iter()
        .filter(|s| !fresh_syms.contains(**s))
        .map(|s| (*s).to_string())
        .collect();

    if missing.is_empty() {
        let ms = start.elapsed().as_millis() as u64;
        tracing::info!(
            "cron/warm: 0 missing (all {} fresh from DB), {} ms",
            fresh_in_db.len(),
            ms
        );
        let result = WarmResult {
            ok: true,
            fresh: fresh_in_db.len() as u32,
            failed: 0,
            ms,
            skipped: false,
            reason: None,
        };
        log_run(state, source, &result).await;
        return Ok(result);
    }

    // ----- Step 4: seed cache with already-fresh DB rows ------------------
    // Cheaper to populate the L1 here than to make every subsequent
    // /quotes/batch call hit the DB layer first.
    for q in &fresh_in_db {
        state.cache.insert(q.symbol.clone(), q.clone()).await;
    }

    // ----- Step 5: fan-out missing via Finnhub ----------------------------
    tracing::info!(
        "cron/warm: fetching {} missing symbols ({:?})",
        missing.len(),
        missing
    );
    let (ok_quotes, failed) = state.finnhub.quote_batch(&missing).await;

    // ----- Step 6: persist + cache the new quotes -------------------------
    if !ok_quotes.is_empty() {
        // Update Postgres first; L1 cache second. If the DB write fails we
        // surface the error and DON'T poison the cache with data that may
        // not survive a restart.
        db.upsert_batch(&ok_quotes).await?;
        for q in &ok_quotes {
            state.cache.insert(q.symbol.clone(), q.clone()).await;
        }
    }

    let fresh_count = (fresh_in_db.len() + ok_quotes.len()) as u32;
    let failed_count = failed.len() as u32;
    let ms = start.elapsed().as_millis() as u64;

    let reason = if failed_count > 0 {
        let failed_syms: Vec<&str> = failed.iter().map(|(s, _)| s.as_str()).collect();
        let sample: Vec<&str> = failed_syms.iter().take(5).copied().collect();
        Some(format!(
            "{} symbol(s) failed: {}{}",
            failed_count,
            sample.join(", "),
            if failed_syms.len() > 5 {
                format!(" +{} more", failed_syms.len() - 5)
            } else {
                String::new()
            }
        ))
    } else {
        None
    };

    tracing::info!(
        "cron/warm: {} fresh ({} new from finnhub), {} failed, {} ms",
        fresh_count,
        ok_quotes.len(),
        failed_count,
        ms
    );

    let result = WarmResult {
        ok: failed_count == 0,
        fresh: fresh_count,
        failed: failed_count,
        ms,
        skipped: false,
        reason,
    };
    log_run(state, source, &result).await;
    Ok(result)
}

/// Best-effort warm-run observability log. Writes a row to `warm_runs` so
/// execution can be verified without Vercel function logs. Failures are
/// warned and swallowed — a logging glitch must never break a warm cycle.
async fn log_run(state: &SharedState, source: &str, result: &WarmResult) {
    if let Some(db) = &state.db {
        if let Err(e) = db.insert_warm_run(source, result).await {
            tracing::warn!(source, error = %e, "warm_runs log insert failed");
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn warm_symbols_matches_ts_constant() {
        // Matches `WARM_SYMBOLS` in src/lib/server/warm.ts. If you change
        // one, change the other — the engine is meant to be a drop-in
        // replacement for the SvelteKit cron.
        assert_eq!(
            WARM_SYMBOLS,
            &["AAPL", "MSFT", "GOOGL", "AMZN", "NVDA", "META", "TSLA", "BRK.B"]
        );
    }

    #[test]
    fn warm_symbols_are_uppercase_valid_tickers() {
        // Sanity: every symbol is uppercase ASCII (Finnhub convention).
        // The one exception is the share-class separator `.` in BRK.B.
        for s in WARM_SYMBOLS {
            assert!(
                s.chars()
                    .all(|c| c.is_ascii_uppercase() || c == '.'),
                "symbol {s} should be uppercase ASCII (dots allowed for BRK.B)"
            );
        }
    }
}
