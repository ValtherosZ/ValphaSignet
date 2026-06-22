//! `GET /candles/:symbol?resolution=D&from=...&to=...` — historical OHLCV.
//!
//! Candles are always fetched fresh from Finnhub on each request (no cache):
//! the volume of candle requests is low (charts load once per page view)
//! and the parameter space is huge (any symbol × any range × any resolution),
//! making cache hit rates low. If this becomes a hot path we'll add a
//! Postgres-backed cache keyed on the full (symbol, resolution, from, to)
//! tuple — but not before profiling.

use axum::extract::{Path, Query, State};
use axum::response::Json;
use chrono::{DateTime, Utc};
use serde::Deserialize;

use crate::domain::{CandleResponse, Resolution};
use crate::error::EngineError;
use crate::state::SharedState;

/// Default look-back if `from` is omitted. 1 year matches the dashboard's
/// primary chart's default range.
pub const DEFAULT_LOOKBACK_DAYS: i64 = 365;

/// Default resolution if omitted. Daily is what the dashboard chart uses.
pub const DEFAULT_RESOLUTION: Resolution = Resolution::Daily;

#[derive(Debug, Deserialize)]
pub struct CandlesQuery {
    /// Finnhub resolution code (`1`, `5`, `15`, `60`, `D`). Defaults to `D`.
    pub resolution: Option<String>,
    /// Unix-seconds start. Defaults to 365 days ago.
    pub from: Option<i64>,
    /// Unix-seconds end. Defaults to now.
    pub to: Option<i64>,
}

impl CandlesQuery {
    fn resolution(&self) -> Result<Resolution, EngineError> {
        match self.resolution.as_deref().unwrap_or("D") {
            "1" => Ok(Resolution::OneMinute),
            "5" => Ok(Resolution::FiveMinutes),
            "15" => Ok(Resolution::FifteenMinutes),
            "60" => Ok(Resolution::Hourly),
            "D" => Ok(Resolution::Daily),
            other => {
                tracing::warn!(resolution = other, "candles: bad resolution");
                Err(EngineError::BadRequest { field: "resolution" })
            }
        }
    }

    fn range(&self) -> (DateTime<Utc>, DateTime<Utc>) {
        let now = Utc::now();
        let to = self
            .to
            .and_then(|t| DateTime::from_timestamp(t, 0))
            .unwrap_or(now);
        let from = self
            .from
            .and_then(|t| DateTime::from_timestamp(t, 0))
            .unwrap_or(to - chrono::Duration::days(DEFAULT_LOOKBACK_DAYS));
        (from, to)
    }
}

/// `GET /candles/:symbol`
pub async fn candles(
    state: State<SharedState>,
    Path(mut symbol): Path<String>,
    Query(params): Query<CandlesQuery>,
) -> Result<Json<CandleResponse>, EngineError> {
    symbol = symbol.trim().to_uppercase();
    if symbol.is_empty() {
        return Err(EngineError::BadRequest { field: "symbol" });
    }

    let resolution = params.resolution()?;
    let (from, to) = params.range();

    if from >= to {
        return Err(EngineError::BadRequest { field: "from" });
    }

    tracing::debug!(
        symbol = %symbol,
        ?resolution,
        from = %from,
        to = %to,
        "candles fetch"
    );

    let candles = state
        .finnhub
        .candles(&symbol, resolution, from, to)
        .await?;

    if candles.is_empty() {
        // Distinct from SymbolNotFound: the symbol may be valid but the
        // range/resolution produced no data (weekend, pre-IPO, etc.). Mirror
        // Finnhub's `s: "no_data"` as an empty array with HTTP 200.
        tracing::debug!(symbol = %symbol, "candles: empty result");
    }

    Ok(Json(CandleResponse {
        symbol,
        resolution,
        candles,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolution_parses_known_codes() {
        let cases = [
            ("1", Resolution::OneMinute),
            ("5", Resolution::FiveMinutes),
            ("15", Resolution::FifteenMinutes),
            ("60", Resolution::Hourly),
            ("D", Resolution::Daily),
        ];
        for (code, expected) in cases {
            let q = CandlesQuery {
                resolution: Some(code.into()),
                from: None,
                to: None,
            };
            assert_eq!(q.resolution().unwrap(), expected, "code {code}");
        }
    }

    #[test]
    fn resolution_defaults_to_daily() {
        let q = CandlesQuery {
            resolution: None,
            from: None,
            to: None,
        };
        assert_eq!(q.resolution().unwrap(), Resolution::Daily);
    }

    #[test]
    fn resolution_rejects_unknown() {
        let q = CandlesQuery {
            resolution: Some("W".into()),
            from: None,
            to: None,
        };
        assert!(q.resolution().is_err());
    }

    #[test]
    fn range_defaults_to_one_year() {
        let q = CandlesQuery {
            resolution: None,
            from: None,
            to: None,
        };
        let (from, to) = q.range();
        let span = to - from;
        // 365 days ± 2 hours (in case of DST boundary in tests).
        let lower = chrono::Duration::days(364);
        let upper = chrono::Duration::days(366);
        assert!(span > lower && span < upper, "span was {span}");
    }

    #[test]
    fn range_uses_supplied_from_to() {
        let q = CandlesQuery {
            resolution: None,
            from: Some(1_700_000_000),
            to: Some(1_700_086_400),
        };
        let (from, to) = q.range();
        assert_eq!(from.timestamp(), 1_700_000_000);
        assert_eq!(to.timestamp(), 1_700_086_400);
    }
}
