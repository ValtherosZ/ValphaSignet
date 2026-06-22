//! Domain error model.
//!
//! Implements axum's `IntoResponse` so any handler returning
//! `Result<T, EngineError>` auto-coerces into a structured HTTP response.
//!
//! Architectural rule: only safe messages reach the client. Provider / IO
//! failures are folded into `Internal` so upstream stack traces, hostnames,
//! or API keys are never leaked across the boundary. The full error is
//! always logged server-side at WARN.

use axum::{http::StatusCode, response::{IntoResponse, Response}, Json};
use serde::Serialize;
use thiserror::Error;

/// Unified JSON envelope shared verbatim with the Go API Gateway, which
/// mirrors this exact shape when proxying errors back to the TanStack BFF.
#[derive(Debug, Serialize)]
pub struct ErrorBody {
    pub error: ErrorDetail,
}

#[derive(Debug, Serialize)]
pub struct ErrorDetail {
    pub code: &'static str,
    pub message: String,
}

#[derive(Debug, Error)]
pub enum EngineError {
    #[error("invalid configuration: {0}")]
    Config(String),

    #[error("invalid request: field `{field}`")]
    BadRequest { field: &'static str },

    #[error("symbol not found: {symbol}")]
    SymbolNotFound { symbol: String },

    #[error("upstream market-data provider timed out")]
    UpstreamTimeout,

    #[error("service unavailable: {reason}")]
    ServiceUnavailable { reason: &'static str },

    #[error("an internal error occurred. please try again later.")]
    Internal,
}

impl EngineError {
    /// Stable machine-readable code (distinct from HTTP status) so the
    /// SvelteKit BFF can branch on failure mode without parsing strings.
    pub fn code(&self) -> &'static str {
        match self {
            Self::Config(_) => "ENGINE_CONFIG",
            Self::BadRequest { .. } => "BAD_REQUEST",
            Self::SymbolNotFound { .. } => "SYMBOL_NOT_FOUND",
            Self::UpstreamTimeout => "UPSTREAM_TIMEOUT",
            Self::ServiceUnavailable { .. } => "SERVICE_UNAVAILABLE",
            Self::Internal => "INTERNAL",
        }
    }

    /// Returns the message safe to surface to the client. Internal/Config
    /// variants always hide specifics behind a generic message.
    fn safe_message(&self) -> String {
        match self {
            Self::BadRequest { .. }
            | Self::SymbolNotFound { .. }
            | Self::UpstreamTimeout
            | Self::ServiceUnavailable { .. } => self.to_string(),
            Self::Config(_) | Self::Internal => {
                "an internal error occurred. please try again later.".into()
            }
        }
    }

    /// HTTP status mapped from the error variant.
    pub fn status_code(&self) -> StatusCode {
        match self {
            Self::Config(_) | Self::Internal => StatusCode::INTERNAL_SERVER_ERROR,
            Self::BadRequest { .. } => StatusCode::BAD_REQUEST,
            Self::SymbolNotFound { .. } => StatusCode::NOT_FOUND,
            Self::UpstreamTimeout => StatusCode::GATEWAY_TIMEOUT,
            Self::ServiceUnavailable { .. } => StatusCode::SERVICE_UNAVAILABLE,
        }
    }
}

// ----- Foreign error conversions ------------------------------------------
// All hide internal detail behind the existing variants; the full diagnostic
// context is logged server-side at WARN before the conversion drops it.

impl From<sqlx::Error> for EngineError {
    fn from(e: sqlx::Error) -> Self {
        tracing::warn!(error = ?e, "db error");
        Self::Internal
    }
}

impl From<crate::sources::finnhub::FinnhubError> for EngineError {
    fn from(e: crate::sources::finnhub::FinnhubError) -> Self {
        use crate::sources::finnhub::FinnhubError::*;
        match e {
            Timeout(_) | RateLimited => Self::UpstreamTimeout,
            MissingApiKey => Self::ServiceUnavailable {
                reason: "FINNHUB_API_KEY not configured",
            },
            other @ (Status(_, _) | Transport(_) | Decode(_)) => {
                tracing::warn!(error = ?other, "finnhub error");
                Self::Internal
            }
        }
    }
}

impl IntoResponse for EngineError {
    fn into_response(self) -> Response {
        // Full diagnostic context server-side; only safe body to client.
        tracing::warn!(
            "engine error: code={} status={} display={}",
            self.code(),
            self.status_code(),
            self
        );

        let status = self.status_code();
        (
            status,
            Json(ErrorBody {
                error: ErrorDetail {
                    code: self.code(),
                    message: self.safe_message(),
                },
            }),
        )
            .into_response()
    }
}
