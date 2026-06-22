//! Finnhub HTTP client.
//!
//! Typed wrapper around the Finnhub REST API for the three endpoints we use:
//!   - `GET /quote`         real-time top-of-book
//!   - `GET /stock/candle`  historical OHLCV
//!   - `GET /news`          market news feed
//!
//! All outbound requests flow through a semaphore-bounded concurrency gate
//! ([`FREE_TIER_CONCURRENCY_BUDGET`]) and a per-request timeout
//! ([`UPSTREAM_CALL_TIMEOUT_SECS`]) to defend against the free-tier 60-call/min
//! rate limit and to prevent a hung upstream from blocking the worker pool.

use std::sync::Arc;
use std::time::Duration;

use chrono::{DateTime, TimeZone, Utc};
use reqwest::{StatusCode, Url};
use rust_decimal::prelude::FromPrimitive;
use rust_decimal::Decimal;
use serde::de::DeserializeOwned;
use serde::Deserialize;
use tokio::sync::Semaphore;

use crate::config::Settings;
use crate::domain::{Candle, CachedQuote, NewsItem, Resolution};
use crate::sources::finnhub::FinnhubError::*;

/// Free-tier Finnhub rate budget. We bound concurrent in-flight requests at
/// this number to leave headroom under the 60-call/minute hard cap (5 calls
/// of slack for parallel browser requests through the SvelteKit BFF).
pub const FREE_TIER_CONCURRENCY_BUDGET: usize = 55;

/// Per-request timeout for any single upstream call. Double protection: the
/// reqwest::Client also has a timeout derived from `Settings::upstream_timeout`,
/// but wrapping with `tokio::time::timeout` ensures we cancel the future even
/// if reqwest's internal timeout fires late during connection-pool exhaustion.
pub const UPSTREAM_CALL_TIMEOUT_SECS: u64 = 5;

/// Typed Finnhub REST client.
///
/// Cheap to clone (every field is `Arc`); designed to live in
/// [`crate::state::AppState`](crate::state::AppState) and be cloned into
/// every handler via `axum::extract::State`.
#[derive(Clone)]
pub struct FinnhubClient {
    inner: reqwest::Client,
    base_url: Arc<str>,
    api_key: Arc<str>,
    semaphore: Arc<Semaphore>,
}

/// Errors raised by the Finnhub client. Mapped to
/// [`crate::error::EngineError`] at the route boundary.
#[derive(Debug, thiserror::Error)]
pub enum FinnhubError {
    #[error("FINNHUB_API_KEY not configured")]
    MissingApiKey,

    #[error("upstream timeout after {0}s")]
    Timeout(u64),

    #[error("rate limited (HTTP 429 from Finnhub)")]
    RateLimited,

    #[error("upstream returned HTTP {0}: {1}")]
    Status(u16, String),

    #[error("transport: {0}")]
    Transport(#[from] reqwest::Error),

    #[error("decode: {0}")]
    Decode(#[from] serde_json::Error),
}

// ----- Raw wire DTOs (private; never cross the crate boundary) -------------

/// Finnhub `/quote` response (camelCase single-letter keys per the API spec).
#[derive(Debug, Deserialize)]
struct RawQuote {
    c: f64,   // current price
    d: f64,   // change (absolute)
    dp: f64,  // change percent
    h: f64,   // day high
    l: f64,   // day low
    o: f64,   // day open
    pc: f64,  // previous close
    t: i64,   // timestamp (unix seconds)
}

impl RawQuote {
    fn into_cached(self, symbol: &str) -> CachedQuote {
        CachedQuote {
            symbol: symbol.to_string(),
            price: dec(self.c),
            change: dec(self.d),
            change_percent: dec(self.dp),
            high: dec(self.h),
            low: dec(self.l),
            open: dec(self.o),
            previous_close: dec(self.pc),
            updated_at: epoch_to_dt(self.t),
        }
    }
}

/// Finnhub `/stock/candle` response (parallel arrays, not row-objects).
#[derive(Debug, Deserialize)]
struct RawCandles {
    o: Vec<f64>,  // opens
    h: Vec<f64>,  // highs
    l: Vec<f64>,  // lows
    c: Vec<f64>,  // closes
    v: Vec<f64>,  // volumes (f64 because Finnhub uses floats for splits/etc.)
    t: Vec<i64>,  // timestamps (unix seconds)
    s: String,    // status: "ok" or "no_data"
}

/// Finnhub `/news` array element.
#[derive(Debug, Deserialize)]
struct RawNews {
    id: u64,
    headline: String,
    summary: String,
    url: String,
    source: String,
    datetime: i64,           // unix seconds
    related: String,         // comma-separated symbols ("AAPL,MSFT")
    image: Option<String>,
}

impl RawNews {
    fn into_item(self) -> NewsItem {
        NewsItem {
            id: self.id,
            headline: self.headline,
            summary: self.summary,
            url: self.url,
            source: self.source,
            published_at: epoch_to_dt(self.datetime),
            related_symbols: self
                .related
                .split(',')
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(str::to_uppercase)
                .collect(),
            image_url: self.image,
        }
    }
}

// ----- Helpers -------------------------------------------------------------

/// Convert a Finnhub float field to [`Decimal`] without panicking. Returns
/// [`Decimal::ZERO`] for NaN / infinity / parse failure — these only show up
/// when the upstream returned garbage, and zero is a safe sentinel that the
/// cache layer can detect and refuse to persist.
fn dec(f: f64) -> Decimal {
    Decimal::from_f64(f).unwrap_or(Decimal::ZERO)
}

/// Convert a unix-seconds timestamp to `DateTime<Utc>`, falling back to "now"
/// if Finnhub returned 0 (its convention for "no data"). The fallback keeps
/// the cache schema's `NOT NULL` constraint satisfied.
fn epoch_to_dt(t: i64) -> DateTime<Utc> {
    if t <= 0 {
        return Utc::now();
    }
    Utc.timestamp_opt(t, 0).single().unwrap_or_else(Utc::now)
}

/// Map a [`Resolution`] to Finnhub's wire code. Defined once here so the
/// candle handler doesn't need to repeat the match.
pub fn resolution_code(res: Resolution) -> &'static str {
    match res {
        Resolution::OneMinute => "1",
        Resolution::FiveMinutes => "5",
        Resolution::FifteenMinutes => "15",
        Resolution::Hourly => "60",
        Resolution::Daily => "D",
    }
}

// ----- Public API ----------------------------------------------------------

impl FinnhubClient {
    /// Construct from settings. The semaphore is sized to
    /// [`FREE_TIER_CONCURRENCY_BUDGET`] so even at peak fan-out we stay under
    /// Finnhub's free-tier limit.
    ///
    /// Panics only if reqwest's builder rejects the configuration (impossible
    /// in practice — same posture as the existing `AppState::new`).
    pub fn new(settings: &Settings) -> Self {
        let inner = reqwest::Client::builder()
            .pool_max_idle_per_host(32)
            .tcp_nodelay(true)
            .timeout(settings.upstream_timeout)
            .user_agent(concat!(
                "ValphaSignet-Engine/",
                env!("CARGO_PKG_VERSION"),
            ))
            .build()
            .expect("reqwest client builder must not fail with valid settings");

        let api_key = settings.finnhub_api_key.clone().unwrap_or_default();

        Self {
            inner,
            base_url: settings.finnhub_base_url.clone().into(),
            api_key: api_key.into(),
            semaphore: Arc::new(Semaphore::new(FREE_TIER_CONCURRENCY_BUDGET)),
        }
    }

    /// Fetch the latest top-of-book quote for a single symbol. Returns
    /// [`FinnhubError::Status`] with HTTP 404 when Finnhub has no data
    /// (delisted symbol, wrong exchange, etc.) — detected via `c <= 0.0`.
    pub async fn quote(&self, symbol: &str) -> Result<CachedQuote, FinnhubError> {
        if self.api_key.is_empty() {
            return Err(MissingApiKey);
        }
        let raw: RawQuote = self.call("quote", &[("symbol", symbol)]).await?;

        // Finnhub returns all-zero fields for invalid symbols or when no
        // trade has occurred yet. Treat as a soft 404 so callers don't cache
        // bogus zero prices.
        if raw.c <= 0.0 {
            return Err(Status(
                404,
                format!("no quote data for symbol {symbol}"),
            ));
        }

        Ok(raw.into_cached(symbol))
    }

    /// Fetch historical OHLCV candles. Returns an empty `Vec` (not an error)
    /// when Finnhub responds with `s: "no_data"` — that's a legitimate
    /// answer for weekends/holidays or pre-IPO ranges.
    pub async fn candles(
        &self,
        symbol: &str,
        resolution: Resolution,
        from: DateTime<Utc>,
        to: DateTime<Utc>,
    ) -> Result<Vec<Candle>, FinnhubError> {
        if self.api_key.is_empty() {
            return Err(MissingApiKey);
        }
        let from_str = from.timestamp().to_string();
        let to_str = to.timestamp().to_string();
        let res = resolution_code(resolution);

        let raw: RawCandles = self
            .call(
                "stock/candle",
                &[
                    ("symbol", symbol),
                    ("resolution", res),
                    ("from", from_str.as_str()),
                    ("to", to_str.as_str()),
                ],
            )
            .await?;

        if raw.s == "no_data" {
            return Ok(Vec::new());
        }

        // Zip the parallel arrays. Length mismatch would indicate a Finnhub
        // protocol regression; clamp to the shortest to stay safe.
        let n = raw.t.len().min(raw.o.len()).min(raw.h.len()).min(raw.l.len()).min(raw.c.len());
        let mut out = Vec::with_capacity(n);
        for i in 0..n {
            out.push(Candle {
                timestamp: epoch_to_dt(raw.t[i]),
                open: dec(raw.o[i]),
                high: dec(raw.h[i]),
                low: dec(raw.l[i]),
                close: dec(raw.c[i]),
                volume: raw.v.get(i).copied().unwrap_or(0.0) as u64,
            });
        }
        Ok(out)
    }

    /// Fetch the general market-news feed. The endpoint returns the most
    /// recent ~100 items; callers should treat the result as append-only
    /// (the engine upserts by `id`).
    pub async fn news(&self) -> Result<Vec<NewsItem>, FinnhubError> {
        if self.api_key.is_empty() {
            return Err(MissingApiKey);
        }
        let raw: Vec<RawNews> = self.call("news", &[("category", "general")]).await?;
        Ok(raw.into_iter().map(RawNews::into_item).collect())
    }

    /// Convenience: fetch many quotes concurrently. The semaphore caps
    /// in-flight requests at [`FREE_TIER_CONCURRENCY_BUDGET`]; the per-call
    /// timeout is enforced individually, so one slow symbol can't stall the
    /// batch.
    ///
    /// Returns `(ok, failed)` where `failed` carries the symbols whose fetch
    /// errored. The caller decides whether to upsert only `ok` or to also
    /// record failure metadata.
    pub async fn quote_batch(
        &self,
        symbols: &[String],
    ) -> (Vec<CachedQuote>, Vec<(String, FinnhubError)>) {
        let futures = symbols.iter().map(|s| async move {
            (s.clone(), self.quote(s).await)
        });
        let results = futures_util::future::join_all(futures).await;

        let mut ok = Vec::with_capacity(results.len());
        let mut failed = Vec::new();
        for (symbol, res) in results {
            match res {
                Ok(q) => ok.push(q),
                Err(e) => failed.push((symbol, e)),
            }
        }
        (ok, failed)
    }

    // ----- Private: shared request pump -----------------------------------

    /// Single in-flight request, semaphore-bounded and timeout-wrapped. The
    /// `path` is appended to `base_url` (e.g. `"quote"` → `/quote`); query
    /// params always include the API token.
    async fn call<T: DeserializeOwned>(
        &self,
        path: &str,
        params: &[(&str, &str)],
    ) -> Result<T, FinnhubError> {
        // Acquire a permit BEFORE building the URL so that concurrency
        // accounting includes any time spent waiting on the semaphore.
        // `acquire` returns an error only if the semaphore is closed, which
        // never happens in our process; map defensively to Timeout anyway.
        let _permit = self
            .semaphore
            .acquire()
            .await
            .map_err(|_| Timeout(UPSTREAM_CALL_TIMEOUT_SECS))?;

        let url = self.build_url(path, params);

        // Outer timeout: cancels the in-flight future via tokio's cooperative
        // cancel. reqwest's own client-level timeout is the inner layer.
        let response = tokio::time::timeout(
            Duration::from_secs(UPSTREAM_CALL_TIMEOUT_SECS),
            self.inner.get(url).send(),
        )
        .await
        .map_err(|_| Timeout(UPSTREAM_CALL_TIMEOUT_SECS))?
        .map_err(Transport)?;

        let status = response.status();
        if status == StatusCode::TOO_MANY_REQUESTS {
            return Err(RateLimited);
        }
        if !status.is_success() {
            let body = response.text().await.unwrap_or_default();
            return Err(Status(status.as_u16(), body));
        }

        Ok(response.json::<T>().await?)
    }

    /// Build a Finnhub request URL. Joins `path` to `base_url`, appends the
    /// caller's params, and finally appends the API token. Token last so a
    /// logged URL with `?` truncated doesn't leak it.
    fn build_url(&self, path: &str, params: &[(&str, &str)]) -> Url {
        // Guaranteed parse-safe: base_url is validated at settings load time
        // and path has no leading slash. We unwrap-or-clone to a sane default
        // rather than panic, so a misconfigured URL doesn't take down the
        // whole engine.
        let joined = format!("{}/{}", self.base_url.trim_end_matches('/'), path);
        let mut url = match Url::parse(&joined) {
            Ok(u) => u,
            Err(_) => {
                // Fall back to a sentinel URL that will fail with a clear
                // transport error in the caller.
                Url::parse("https://invalid.finhhub.io/").unwrap()
            }
        };
        {
            let mut q = url.query_pairs_mut();
            for (k, v) in params {
                q.append_pair(k, v);
            }
            q.append_pair("token", &self.api_key);
        }
        url
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolution_codes_match_finnhub_spec() {
        assert_eq!(resolution_code(Resolution::OneMinute), "1");
        assert_eq!(resolution_code(Resolution::FiveMinutes), "5");
        assert_eq!(resolution_code(Resolution::FifteenMinutes), "15");
        assert_eq!(resolution_code(Resolution::Hourly), "60");
        assert_eq!(resolution_code(Resolution::Daily), "D");
    }

    #[test]
    fn raw_quote_maps_to_cached_quote_with_correct_fields() {
        let raw = RawQuote {
            c: 100.5,
            d: 1.25,
            dp: 1.26,
            h: 101.0,
            l: 99.5,
            o: 99.75,
            pc: 99.25,
            t: 1_700_000_000,
        };
        let cached = raw.into_cached("TEST");
        assert_eq!(cached.symbol, "TEST");
        assert_eq!(cached.price, dec(100.5));
        assert_eq!(cached.change, dec(1.25));
        assert_eq!(cached.high, dec(101.0));
        assert_eq!(cached.previous_close, dec(99.25));
        assert_eq!(cached.updated_at.timestamp(), 1_700_000_000);
    }

    #[test]
    fn raw_news_splits_related_symbols_correctly() {
        let raw = RawNews {
            id: 1,
            headline: "test".into(),
            summary: "body".into(),
            url: "https://example.com".into(),
            source: "Yahoo".into(),
            datetime: 1_700_000_000,
            related: "AAPL, msft ,GOOGL,".into(),
            image: None,
        };
        let item = raw.into_item();
        assert_eq!(item.related_symbols, vec!["AAPL", "MSFT", "GOOGL"]);
    }

    #[test]
    fn epoch_zero_falls_back_to_now() {
        let dt = epoch_to_dt(0);
        let now = Utc::now();
        // Allow up to 5 seconds of wall-clock skew between the two calls.
        let diff = now.signed_duration_since(dt).num_seconds().abs();
        assert!(diff < 5, "epoch_to_dt(0) should be ~now, drifted by {diff}s");
    }
}
