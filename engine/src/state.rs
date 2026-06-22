//! Shared application state, cloned cheaply via `axum::extract::State<Arc<AppState>>`
//! into every worker thread. Holds long-lived resources: the connection-
//! pooled upstream HTTP client, the typed Finnhub client, the database pool,
//! and the in-process quote cache.

use std::sync::Arc;

use crate::cache::{self, SharedCache};
use crate::config::Settings;
use crate::db::Db;
use crate::sources::finnhub::FinnhubClient;

pub struct AppState {
    pub settings: Settings,
    /// Legacy upstream client. Retained for the `/readyz` reachability probe;
    /// new code should prefer the typed [`FinnhubClient`] below.
    pub upstream: reqwest::Client,
    /// Typed Finnhub REST client. Cheap to clone.
    pub finnhub: FinnhubClient,
    /// Postgres pool. Constructed at boot; `Option` allows the engine to start
    /// even when `DATABASE_URL` is unset (the routes that need persistence
    /// will return 503 in that mode).
    pub db: Option<Db>,
    /// L1 in-process cache. L2 is Postgres; L3 is Finnhub upstream.
    pub cache: SharedCache,
}

impl AppState {
    /// Construct from settings. Acquires the Postgres pool asynchronously —
    /// a missing or unreachable DB is logged but does NOT abort boot, so the
    /// operator can probe `/healthz` to investigate.
    pub async fn new(settings: Settings) -> Self {
        let upstream = reqwest::Client::builder()
            .pool_max_idle_per_host(32)
            .tcp_nodelay(true)
            .timeout(settings.upstream_timeout)
            .user_agent(concat!(
                "ValphaSignet-Engine/",
                env!("CARGO_PKG_VERSION"),
            ))
            .build()
            .expect("reqwest client builder must not fail with valid settings");

        let finnhub = FinnhubClient::new(&settings);

        let db = match &settings.database_url {
            Some(url) if !url.is_empty() => match Db::connect(url).await {
                Ok(db) => {
                    tracing::info!("Postgres pool connected");
                    Some(db)
                }
                Err(e) => {
                    tracing::warn!(
                        "Postgres connection failed: {e}. DB-dependent routes will 503. \
                         Set DATABASE_URL to enable persistence."
                    );
                    None
                }
            },
            _ => {
                tracing::warn!(
                    "DATABASE_URL not set. DB-dependent routes (/quotes/*, /cron/*, \
                     /admin/*) will return 503."
                );
                None
            }
        };

        let cache = cache::build();

        Self {
            settings,
            upstream,
            finnhub,
            db,
            cache,
        }
    }
}

/// Convenience alias used in handler signatures.
pub type SharedState = Arc<AppState>;
