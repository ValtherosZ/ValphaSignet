//! In-process quote cache.
//!
//! Replaces the `Map` cache in `src/lib/db/cached-quotes.ts`. Backed by
//! `moka::future::Cache`, which is thread-safe, sized, and supports per-entry
//! TTL — letting us apply market-hours-aware expiry (short while open, long
//! while closed) without a background sweeper.
//!
//! The cache is the L1 read layer. L2 is the `cached_quotes` Postgres table
//! (see [`crate::db`]); the Finnhub upstream is L3 (last resort).
//!
//! ## TTL policy
//!
//! Per-entry TTL is computed at insert time via a custom [`Expiry`] impl that
//! consults [`crate::market_hours::is_open`]. This means:
//!   - Insert during open hours → 15s TTL (price still moving)
//!   - Insert during off-hours → 6h TTL (price static until next session)
//!
//! If the market transitions while an entry is resident, the entry's TTL is
//! NOT adjusted — it expires from its original insert-time TTL. This is
//! correct: a quote inserted at 15:59 with 15s TTL will expire at 16:00:14,
//! triggering a refetch that will then use the 6h off-hours TTL.

use std::sync::Arc;
use std::time::{Duration, Instant};

use moka::future::Cache;
use moka::Expiry;

use crate::domain::CachedQuote;
use crate::market_hours;

/// Cheap-to-clone shared cache handle. Stored in
/// [`crate::state::AppState`](crate::state::AppState) and cloned into every
/// handler via `axum::extract::State`.
pub type SharedCache = Arc<Cache<String, CachedQuote>>;

/// Default max capacity. Moka evicts the least-recently-used entry once this
/// many distinct symbols are resident — sized to comfortably hold the entire
/// S&P 500 with slack for ad-hoc lookups.
pub const DEFAULT_CAPACITY: u64 = 2_000;

/// TTL for entries inserted while the NYSE is open. Short because prices
/// are moving; the SvelteKit BFF will re-fetch frequently via `/quotes/batch`.
pub const TTL_OPEN_SECS: u64 = 15;

/// TTL for entries inserted while the NYSE is closed. Long because quotes
/// are static until the next session's 09:30 ET bell.
pub const TTL_CLOSED_SECS: u64 = 6 * 60 * 60;

/// Per-entry expiry policy. Computes a TTL for each create/update based on
/// the market state at that moment. Read operations don't extend TTL (the
/// standard moka default).
#[derive(Debug, Clone, Copy)]
struct QuoteExpiry;

impl Expiry<String, CachedQuote> for QuoteExpiry {
    fn expire_after_create(
        &self,
        _key: &String,
        _value: &CachedQuote,
        _created_at: Instant,
    ) -> Option<Duration> {
        Some(ttl_for_now())
    }

    fn expire_after_update(
        &self,
        _key: &String,
        _value: &CachedQuote,
        _updated_at: Instant,
        _current_expiry: Option<Duration>,
    ) -> Option<Duration> {
        Some(ttl_for_now())
    }
}

/// TTL to apply for a fresh insert/update right now. Public so callers can
/// reason about expiry in tests or metrics.
pub fn ttl_for_now() -> Duration {
    if market_hours::is_open() {
        Duration::from_secs(TTL_OPEN_SECS)
    } else {
        Duration::from_secs(TTL_CLOSED_SECS)
    }
}

/// Construct a new shared cache with sensible defaults.
pub fn build() -> SharedCache {
    Arc::new(
        Cache::builder()
            .max_capacity(DEFAULT_CAPACITY)
            .expire_after(QuoteExpiry)
            .build(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::CachedQuote;
    use chrono::Utc;
    use rust_decimal::Decimal;

    fn make_quote(symbol: &str) -> CachedQuote {
        CachedQuote {
            symbol: symbol.to_string(),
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

    #[tokio::test]
    async fn cache_stores_and_retrieves_entries() {
        let cache = build();
        let q = make_quote("AAPL");
        cache.insert("AAPL".to_string(), q.clone()).await;
        let got = cache.get(&"AAPL".to_string()).await;
        assert!(got.is_some());
        assert_eq!(got.unwrap().symbol, "AAPL");
    }

    #[tokio::test]
    async fn cache_evicts_lru_at_capacity() {
        // Build a tiny cache to force eviction without allocating 2000 entries.
        let cache: SharedCache = Arc::new(
            Cache::builder()
                .max_capacity(3)
                .expire_after(QuoteExpiry)
                .build(),
        );
        for i in 0..5 {
            let sym = format!("S{i}");
            cache.insert(sym.clone(), make_quote(&sym)).await;
        }
        // Moka evicts asynchronously; `run_pending_tasks` flushes the queue
        // synchronously so the assertion is deterministic.
        cache.run_pending_tasks().await;
        assert!(cache.entry_count() <= 3, "should be at most 3 entries");
    }

    #[test]
    fn ttl_for_now_returns_a_positive_duration() {
        let ttl = ttl_for_now();
        assert!(ttl > Duration::from_secs(0));
        // Sanity bounds: 15s during open, 6h during closed.
        assert!(
            ttl <= Duration::from_secs(TTL_CLOSED_SECS),
            "TTL should not exceed {TTL_CLOSED_SECS}s"
        );
    }
}
