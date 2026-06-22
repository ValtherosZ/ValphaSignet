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

use crate::domain::WarmResult;
use crate::error::EngineError;
use crate::routes::cron;
use crate::state::SharedState;

/// `POST /admin/refresh`
pub async fn refresh(state: State<SharedState>) -> Result<Json<WarmResult>, EngineError> {
    let result = cron::do_warm(&state, true).await?;
    Ok(Json(result))
}
