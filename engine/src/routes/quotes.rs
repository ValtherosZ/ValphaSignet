//! `GET /quotes/batch?symbols=AAPL,MSFT,...` — read-through batch quote fetch.
//!
//! Three-layer read cascade (L1 → L2 → L3):
//!   - **L1** in-process moka cache (TTL 15s while market open, 6h closed)
//!   - **L2** Postgres `cached_quotes` table (fresh-by-TTL, then stale fallback)
//!   - **L3** Finnhub `/quote` (last resort, semaphore-bounded fan-out)
//!
//! Anything fetched from L3 is persisted back to L1+L2 so subsequent calls
//! for the same symbol hit cache. Stale entries from L2 are surfaced
//! separately in the response so the SvelteKit BFF can show "last-known"
//! data with a degraded flag.

use std::collections::HashSet;

use axum::extract::{Query, State};
use axum::response::Json;
use chrono::{DateTime, Duration as ChronoDuration, Utc};
use serde::Deserialize;

use crate::cache::TTL_OPEN_SECS;
use crate::domain::{QuoteBatchResponse, CachedQuote};
use crate::error::EngineError;
use crate::state::SharedState;

/// Maximum symbols per request. Finnhub's free tier is 60 calls/min; a
/// 50-symbol cap leaves headroom under the rate limit even when the cache
/// is fully cold.
pub const MAX_SYMBOLS_PER_REQUEST: usize = 50;

#[derive(Debug, Deserialize)]
pub struct BatchQuery {
    /// Comma-separated symbol list, e.g. `"AAPL,MSFT,GOOGL"`. Symbols are
    /// trimmed and uppercased before lookup.
    pub symbols: String,
}

/// `GET /quotes/batch`
pub async fn batch(
    state: State<SharedState>,
    Query(params): Query<BatchQuery>,
) -> Result<Json<QuoteBatchResponse>, EngineError> {
    // ----- Parse + validate symbol list ----------------------------------
    let symbols: Vec<String> = params
        .symbols
        .split(',')
        .map(|s| s.trim().to_uppercase())
        .filter(|s| !s.is_empty())
        .collect();

    if symbols.is_empty() {
        return Err(EngineError::BadRequest { field: "symbols" });
    }
    if symbols.len() > MAX_SYMBOLS_PER_REQUEST {
        tracing::warn!(
            requested = symbols.len(),
            max = MAX_SYMBOLS_PER_REQUEST,
            "quotes/batch: exceeded symbol cap"
        );
        return Err(EngineError::BadRequest { field: "symbols" });
    }

    // Dedup so downstream fan-out doesn't double-fetch.
    let symbols: Vec<String> = {
        let mut seen: HashSet<String> = HashSet::new();
        symbols.into_iter().filter(|s| seen.insert(s.clone())).collect()
    };

    let db = state.db.as_ref().ok_or(EngineError::ServiceUnavailable {
        reason: "DATABASE_URL not configured",
    })?;

    // ----- L1: moka cache -------------------------------------------------
    let mut fresh: Vec<CachedQuote> = Vec::with_capacity(symbols.len());
    let mut cache_miss: Vec<String> = Vec::new();
    for s in &symbols {
        if let Some(q) = state.cache.get(s).await {
            fresh.push(q);
        } else {
            cache_miss.push(s.clone());
        }
    }

    if cache_miss.is_empty() {
        return Ok(build_response(symbols, fresh, Vec::new(), Vec::new()));
    }

    // ----- L2: Postgres fresh (within TTL) --------------------------------
    // Best-effort: a DB error (table missing, connection blip, etc.) is logged
    // and treated as a total miss so the request still succeeds via L3 Finnhub.
    let cutoff: DateTime<Utc> = Utc::now() - ChronoDuration::seconds(TTL_OPEN_SECS as i64);
    let db_fresh = match db.read_fresh(&cache_miss, cutoff).await {
        Ok(v) => v,
        Err(e) => {
            tracing::warn!(error = ?e, "quotes/batch: L2 read_fresh failed, skipping to L3");
            Vec::new()
        }
    };
    let db_fresh_syms: HashSet<String> = db_fresh.iter().map(|q| q.symbol.clone()).collect();

    // Backfill the L1 cache for the freshly-found rows so the next caller
    // hits L1 directly.
    for q in &db_fresh {
        state.cache.insert(q.symbol.clone(), q.clone()).await;
    }
    fresh.extend(db_fresh);

    let stale_candidates: Vec<String> = cache_miss
        .iter()
        .filter(|s| !db_fresh_syms.contains(*s))
        .cloned()
        .collect();

    // ----- L2.5: Postgres stale (any age) --------------------------------
    let stale = if stale_candidates.is_empty() {
        Vec::new()
    } else {
        match db.read_stale(&stale_candidates).await {
            Ok(v) => v,
            Err(e) => {
                tracing::warn!(error = ?e, "quotes/batch: L2 read_stale failed, skipping to L3");
                Vec::new()
            }
        }
    };
    let stale_syms: HashSet<String> = stale.iter().map(|q| q.symbol.clone()).collect();

    // ----- L3: Finnhub for symbols with NO cached value at all -----------
    let truly_missing: Vec<String> = stale_candidates
        .iter()
        .filter(|s| !stale_syms.contains(*s))
        .cloned()
        .collect();

    let mut final_missing: Vec<String> = truly_missing.clone();
    if !truly_missing.is_empty() {
        tracing::info!(
            "quotes/batch: fetching {} uncached symbols via Finnhub",
            truly_missing.len()
        );
        let (fetched, failed) = state.finnhub.quote_batch(&truly_missing).await;

        if !fetched.is_empty() {
            // Best-effort persist; if Postgres is down we still serve from
            // the in-memory cache for this request's lifetime.
            if let Err(e) = db.upsert_batch(&fetched).await {
                tracing::warn!(error = ?e, "quotes/batch: DB upsert failed, serving from L1 only");
            }
            for q in &fetched {
                state.cache.insert(q.symbol.clone(), q.clone()).await;
            }
            fresh.extend(fetched);
            // Anything we successfully fetched is no longer missing.
            let fetched_syms: HashSet<String> = fresh.iter().map(|q| q.symbol.clone()).collect();
            final_missing = final_missing
                .into_iter()
                .filter(|s| !fetched_syms.contains(s))
                .collect();
        }

        if !failed.is_empty() {
            tracing::warn!(
                "quotes/batch: {} symbols failed at L3: {:?}",
                failed.len(),
                failed.iter().take(3).map(|(s, _)| s.as_str()).collect::<Vec<_>>()
            );
        }
    }

    Ok(build_response(symbols, fresh, stale, final_missing))
}

/// Build the final response, ensuring the requested order is preserved
/// where possible and that "missing" only contains symbols absent from
/// both fresh and stale.
fn build_response(
    requested: Vec<String>,
    fresh: Vec<CachedQuote>,
    stale: Vec<CachedQuote>,
    mut missing: Vec<String>,
) -> Json<QuoteBatchResponse> {
    let have: HashSet<String> = fresh
        .iter()
        .chain(stale.iter())
        .map(|q| q.symbol.clone())
        .collect();
    if missing.is_empty() {
        missing = requested
            .into_iter()
            .filter(|s| !have.contains(s))
            .collect();
    }
    Json(QuoteBatchResponse { fresh, stale, missing })
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::Utc;
    use rust_decimal::Decimal;

    fn quote(sym: &str) -> CachedQuote {
        CachedQuote {
            symbol: sym.into(),
            price: Decimal::from(100),
            change: Decimal::ZERO,
            change_percent: Decimal::ZERO,
            high: Decimal::from(100),
            low: Decimal::from(100),
            open: Decimal::from(100),
            previous_close: Decimal::from(100),
            updated_at: Utc::now(),
        }
    }

    #[test]
    fn build_response_preserves_missing_diff() {
        let resp = build_response(
            vec!["AAPL".into(), "MSFT".into(), "NOPE".into()],
            vec![quote("AAPL")],
            vec![quote("MSFT")],
            Vec::new(),
        );
        let body = resp.0;
        assert_eq!(body.fresh.len(), 1);
        assert_eq!(body.stale.len(), 1);
        assert_eq!(body.missing, vec!["NOPE".to_string()]);
    }

    #[test]
    fn build_response_uses_supplied_missing_when_present() {
        let resp = build_response(
            vec!["AAPL".into()],
            Vec::new(),
            Vec::new(),
            vec!["AAPL".into()],
        );
        assert_eq!(resp.0.missing, vec!["AAPL".to_string()]);
    }

    #[test]
    fn build_response_empty_when_everything_fresh() {
        let resp = build_response(
            vec!["AAPL".into(), "MSFT".into()],
            vec![quote("AAPL"), quote("MSFT")],
            Vec::new(),
            Vec::new(),
        );
        assert!(resp.0.missing.is_empty());
        assert!(resp.0.stale.is_empty());
        assert_eq!(resp.0.fresh.len(), 2);
    }

    #[test]
    fn deserializes_comma_separated_symbols() {
        // Verify serde accepts the expected wire shape.
        let q: BatchQuery = serde_json::from_str(r#"{"symbols":"AAPL, msft ,GOOGL"}"#).unwrap();
        assert_eq!(q.symbols, "AAPL, msft ,GOOGL");
    }
}
