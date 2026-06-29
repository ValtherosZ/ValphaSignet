//! `POST /admin/refresh` — operator-triggered cache refresh.
//!
//! Auth: `INTERNAL_API_SECRET` (same audience as `/quotes/*` and
//! `/candles/*` — the SvelteKit BFF). Called by the dashboard's "Refresh
//! data" button via the BFF proxy.
//!
//! Identical to [`crate::routes::cron::warm`] but skips the market-hours
//! gate (`force: true`). The operator is explicitly opting in to a refresh
//! outside regular hours — useful for testing, post-deploy validation, or
//! debugging the cache pipeline.

use axum::{extract::State, response::Json};

use crate::domain::{WarmResult, WarmRunEntry};
use crate::error::EngineError;
use crate::routes::cron;
use crate::state::SharedState;

/// `POST /admin/refresh`
pub async fn refresh(state: State<SharedState>) -> Result<Json<WarmResult>, EngineError> {
    let result = cron::do_warm(&state, true).await?;
    Ok(Json(result))
}

/// `GET /admin/warm-runs`
///
/// Returns the 20 most recent warm-cycle executions (newest first) from the
/// `warm_runs` log table. Written on every `/cron/warm` and `/admin/refresh`
/// call for durable observability — queryable without Vercel function logs.
pub async fn warm_runs(state: State<SharedState>) -> Result<Json<Vec<WarmRunEntry>>, EngineError> {
    let db = state.db.as_ref().ok_or(EngineError::ServiceUnavailable {
        reason: "DATABASE_URL not configured",
    })?;
    let runs = db.recent_warm_runs(20).await?;
    Ok(Json(runs))
}
