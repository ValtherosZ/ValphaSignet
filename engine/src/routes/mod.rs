//! Route registration. Kept central so the URL surface is auditable in one
//! place and the architectural contract (who may call what) is obvious.
//!
//! ## Auth topology
//!
//! | Routes                              | Auth                                       |
//! |-------------------------------------|--------------------------------------------|
//! | `/healthz`, `/readyz`               | none (liveness/readiness)                  |
//! | `/cron/*`                           | `CRON_SECRET` bearer                       |
//! | `/admin/*`                          | `INTERNAL_API_SECRET` bearer               |
//! | `/quotes/*`, `/candles/*`,          | `INTERNAL_API_SECRET` bearer OR Clerk JWT  |
//! | `/api/portfolio-stats`              | (dual; JWT path enabled when JWKS configured) |
//!
//! The data routes accept EITHER the BFF shared secret (SvelteKit server code)
//! OR a verifiable Clerk session JWT (browser, direct-to-engine). The BFF
//! path never authenticates the end user here; the browser path does, and the
//! verified `sub` is attached as `AuthUser` for handlers that need it.
//!
//! Four sub-routers are built with their own auth layers, then merged.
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

	// Public routes — no auth (liveness probes).
	let public = Router::new()
		.route("/healthz", get(health::live))
		.route("/readyz", get(health::ready));

	// Cron routes — Vercel Cron calls these with `Authorization: Bearer <CRON_SECRET>`.
	let cron_routes = Router::new()
		.route("/cron/warm", axum::routing::post(cron::warm))
		.route_layer(from_fn_with_state(cron_secret, auth::require_cron));

	// Operator routes — SvelteKit server code only (`Authorization: Bearer
	// <INTERNAL_API_SECRET>`). Never browser-callable.
	let admin_routes = Router::new()
		.route("/admin/refresh", axum::routing::post(admin::refresh))
		.route("/admin/warm-runs", get(admin::warm_runs))
		.route_layer(from_fn_with_state(internal_secret.clone(), auth::require_internal));

	// Data routes — accept EITHER the BFF shared secret (server-to-server) OR
	// a Clerk session JWT (browser, direct-to-engine). When Clerk isn't
	// configured (`CLERK_JWKS_URL` unset) this degrades to secret-only so the
	// BFF-proxy topology keeps working unchanged.
	let data_routes = Router::new()
		.route("/quotes/batch", get(quotes::batch))
		.route("/candles/{symbol}", get(candles::candles))
		.route("/api/portfolio-stats", axum::routing::post(portfolio::stats));
	let data_routes = match state.clerk.clone() {
		Some(clerk) => data_routes.route_layer(from_fn_with_state(
			auth::DualAuth {
				internal: internal_secret.clone(),
				clerk,
			},
			auth::require_internal_or_clerk,
		)),
		None => data_routes
			.route_layer(from_fn_with_state(internal_secret.clone(), auth::require_internal)),
	};

	public
		.merge(cron_routes)
		.merge(admin_routes)
		.merge(data_routes)
		.with_state(state)
}
