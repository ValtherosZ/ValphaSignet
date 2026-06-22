//! Health endpoints.
//!
//! `/healthz` — liveness: process is up and the dispatch loop responds.
//! `/readyz` — readiness: upstream provider DNS resolves & TCP reachable.

use axum::{extract::State, response::Json};
use serde::Serialize;

use crate::state::SharedState;

#[derive(Serialize)]
pub struct HealthStatus {
    pub status: &'static str,
    pub service: &'static str,
    pub version: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub debug: Option<DebugInfo>,
}

#[derive(Serialize)]
pub struct DebugInfo {
    pub has_internal_secret: bool,
    pub has_cron_secret: bool,
    pub has_database_url: bool,
    pub has_finnhub_key: bool,
    pub has_db_pool: bool,
    pub internal_secret_len: usize,
    pub cron_secret_len: usize,
    pub bind_addr: String,
}

impl HealthStatus {
    fn new(status: &'static str) -> Self {
        Self {
            status,
            service: "valphasignet-engine",
            version: env!("CARGO_PKG_VERSION"),
            debug: None,
        }
    }
}

pub async fn live(state: State<SharedState>) -> Json<HealthStatus> {
    let mut h = HealthStatus::new("ok");
    h.debug = Some(DebugInfo {
        has_internal_secret: state.settings.internal_api_secret.is_some(),
        has_cron_secret: state.settings.cron_secret.is_some(),
        has_database_url: state.settings.database_url.is_some(),
        has_finnhub_key: state.settings.finnhub_api_key.is_some(),
        has_db_pool: state.db.is_some(),
        internal_secret_len: state.settings.internal_api_secret.as_ref().map_or(0, |s| s.len()),
        cron_secret_len: state.settings.cron_secret.as_ref().map_or(0, |s| s.len()),
        bind_addr: state.settings.bind_addr.to_string(),
    });
    Json(h)
}

pub async fn ready(state: State<SharedState>) -> Json<HealthStatus> {
    // Lightweight upstream reachability probe. A connection failure degrades
    // readiness without crashing — the gateway can back off / retry.
    let status = match state.upstream.get(&state.settings.finnhub_base_url).send().await {
        Ok(_) => "ok",
        Err(e) => {
            tracing::warn!("readyz upstream probe failed: {e}");
            "degraded"
        }
    };
    Json(HealthStatus::new(status))
}
