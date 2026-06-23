//! Environment-driven configuration.
//!
//! All settings have safe defaults for local development. Production values
//! are injected via environment variables (Vercel project env vars).
//!
//! Server-lifecycle knobs (bind address, TLS cert/key, worker thread count)
//! used to live here when the engine ran as a self-hosted axum-server binary.
//! They were removed when the engine moved onto Vercel Serverless Functions —
//! the platform owns the listener, TLS termination, and concurrency.

use std::time::Duration;

use crate::error::EngineError;

#[derive(Debug, Clone)]
pub struct Settings {
    /// Upstream market-data provider (Finnhub) base URL + key.
    pub finnhub_base_url: String,
    pub finnhub_api_key: Option<String>,

    /// Postgres connection string for the `cached_quotes` store. Required
    /// for `/quotes/*` and `/cron/*` endpoints; absence causes
    /// [`AppState::new`](crate::state::AppState::new) to log a warning and
    /// degrade (DB-dependent routes return 503).
    pub database_url: Option<String>,

    /// Shared secret for Vercel Cron → engine calls on `/cron/*`.
    pub cron_secret: Option<String>,

    /// Shared secret for SvelteKit BFF → engine calls on `/quotes/*`,
    /// `/candles/*`, `/admin/*`. Distinct from `cron_secret` so the two
    /// audiences can be rotated independently.
    pub internal_api_secret: Option<String>,

    /// Request budget for upstream provider calls.
    pub upstream_timeout: Duration,
}

impl Settings {
    pub fn load() -> Result<Self, EngineError> {
        let upstream_timeout = Duration::from_secs(
            std::env::var("ENGINE_UPSTREAM_TIMEOUT_SECS")
                .ok()
                .and_then(|v| v.parse().ok())
                .unwrap_or(8),
        );

        Ok(Self {
            finnhub_base_url: std::env::var("FINNHUB_BASE_URL")
                .unwrap_or_else(|_| "https://finnhub.io/api/v1".into()),
            finnhub_api_key: std::env::var("FINNHUB_API_KEY").ok(),
            database_url: std::env::var("DATABASE_URL").ok(),
            cron_secret: std::env::var("CRON_SECRET").ok(),
            internal_api_secret: std::env::var("INTERNAL_API_SECRET").ok(),
            upstream_timeout,
        })
    }
}
