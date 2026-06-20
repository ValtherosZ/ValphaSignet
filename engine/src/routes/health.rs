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
}

impl HealthStatus {
    fn new(status: &'static str) -> Self {
        Self {
            status,
            service: "valphasignet-engine",
            version: env!("CARGO_PKG_VERSION"),
        }
    }
}

pub async fn live(_state: State<SharedState>) -> Json<HealthStatus> {
    Json(HealthStatus::new("ok"))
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
