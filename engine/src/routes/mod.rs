//! Route registration. Kept central so the URL surface is auditable in one
//! place and the architectural contract (what the Go gateway may call) is
//! obvious.

use axum::{routing::get, Router};

use crate::state::SharedState;

pub mod health;
pub mod portfolio;
pub mod ws;

/// Builds the engine's HTTP/WS router, wiring each handler at its declared
/// URL and injecting the shared application state.
pub fn router(state: SharedState) -> Router {
    Router::new()
        .route("/healthz", get(health::live))
        .route("/readyz", get(health::ready))
        .route("/api/portfolio-stats", get(portfolio::stats))
        .route("/ws/market-data", get(ws::market_data))
        .with_state(state)
}
