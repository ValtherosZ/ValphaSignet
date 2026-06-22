//! Route registration. Kept central so the URL surface is auditable in one
//! place and the architectural contract (who may call what) is obvious.
//!
//! ## Auth topology
//!
//! | Routes                              | Auth                       |
//! |-------------------------------------|----------------------------|
//! | `/healthz`, `/readyz`               | none (liveness/readiness)  |
//! | `/api/portfolio-stats`, `/ws/*`     | none (Phase 3 will add)    |
//! | `/cron/*`                           | `CRON_SECRET` bearer       |
//! | `/quotes/*`, `/candles/*`, `/admin` | `INTERNAL_API_SECRET` bearer |
//!
//! Three sub-routers are built with their own auth layers, then merged.
//! `route_layer` applies to ALL routes on a Router regardless of insertion
//! order, so layering MUST happen on sub-routers BEFORE the merge — putting
//! all routes on one Router and calling `route_layer` twice would stack
//! both auth layers on every route.

use std::sync::Arc;

use axum::middleware::from_fn_with_state;
use axum::{routing::get, Router};

use crate::auth::{self, Secret};
use crate::state::SharedState;

pub mod admin;
pub mod candles;
pub mod cron;
pub mod health;
pub mod portfolio;
pub mod quotes;
pub mod ws;

/// Builds the engine's HTTP/WS router, wiring each handler at its declared
/// URL and injecting the shared application state.
pub fn router(state: SharedState) -> Router {
    // Extract secrets BEFORE moving state into the router. Each sub-router
    // gets its own Secret so the two audiences can be rotated independently.
    let cron_secret: Secret = Arc::<str>::from(state.settings.cron_secret.as_deref().unwrap_or(""));
    let internal_secret: Secret =
        Arc::<str>::from(state.settings.internal_api_secret.as_deref().unwrap_or(""));

    if state.settings.cron_secret.is_none() {
        tracing::warn!(
            "CRON_SECRET not set — /cron/* endpoints will reject all calls. \
             Set CRON_SECRET in the environment to enable."
        );
    }
    if state.settings.internal_api_secret.is_none() {
        tracing::warn!(
            "INTERNAL_API_SECRET not set — /quotes/*, /candles/*, /admin/* endpoints will \
             reject all calls. Set INTERNAL_API_SECRET in the environment to enable."
        );
    }

    // Public routes — no auth (liveness probes, legacy Phase 1 stubs).
    let public = Router::new()
        .route("/healthz", get(health::live))
        .route("/readyz", get(health::ready))
        .route("/api/portfolio-stats", get(portfolio::stats))
        .route("/ws/market-data", get(ws::market_data));

    // Cron routes — Vercel Cron calls these with `Authorization: Bearer <CRON_SECRET>`.
    let cron_routes = Router::new()
        .route("/cron/warm", axum::routing::post(cron::warm))
        .route_layer(from_fn_with_state(cron_secret, auth::require_cron));

    // BFF routes — SvelteKit server code calls these with
    // `Authorization: Bearer <INTERNAL_API_SECRET>`. Never exposed to browsers.
    let bff_routes = Router::new()
        .route("/quotes/batch", get(quotes::batch))
        .route("/candles/:symbol", get(candles::candles))
        .route("/admin/refresh", axum::routing::post(admin::refresh))
        .route_layer(from_fn_with_state(internal_secret, auth::require_internal));

    public
        .merge(cron_routes)
        .merge(bff_routes)
        .with_state(state)
}
