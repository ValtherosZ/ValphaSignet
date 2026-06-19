//! Domain error model.
//!
//! Implements Actix's `ResponseError` so any handler returning
//! `Result<T, EngineError>` auto-coerces into a structured HTTP response.
//! See https://actix.rs/docs/errors.
//!
//! Architectural rule: only safe messages reach the client. Provider / IO
//! failures are folded into `Internal` so upstream stack traces, hostnames,
//! or API keys are never leaked across the boundary. The full error is
//! always logged server-side at WARN.

use actix_web::{http::StatusCode, HttpResponse, ResponseError};
use derive_more::{Display, Error};
use serde::Serialize;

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

#[derive(Debug, Display, Error)]
pub enum EngineError {
    #[display("invalid configuration: {_0}")]
    Config(String),

    #[display("invalid request: field `{field}`")]
    BadRequest { field: &'static str },

    #[display("symbol not found: {symbol}")]
    SymbolNotFound { symbol: String },

    #[display("upstream market-data provider timed out")]
    UpstreamTimeout,

    #[display("an internal error occurred. please try again later.")]
    Internal,
}

impl EngineError {
    /// Stable machine-readable code (distinct from HTTP status) so the Go
    /// gateway can branch on failure mode without parsing strings.
    pub fn code(&self) -> &'static str {
        match self {
            Self::Config(_) => "ENGINE_CONFIG",
            Self::BadRequest { .. } => "BAD_REQUEST",
            Self::SymbolNotFound { .. } => "SYMBOL_NOT_FOUND",
            Self::UpstreamTimeout => "UPSTREAM_TIMEOUT",
            Self::Internal => "INTERNAL",
        }
    }

    /// Returns the message safe to surface to the client. Internal/Config
    /// variants always hide specifics behind a generic message.
    fn safe_message(&self) -> String {
        match self {
            Self::BadRequest { .. }
            | Self::SymbolNotFound { .. }
            | Self::UpstreamTimeout => self.to_string(),
            Self::Config(_) | Self::Internal => {
                "an internal error occurred. please try again later.".into()
            }
        }
    }
}

impl ResponseError for EngineError {
    fn status_code(&self) -> StatusCode {
        match self {
            Self::Config(_) | Self::Internal => StatusCode::INTERNAL_SERVER_ERROR,
            Self::BadRequest { .. } => StatusCode::BAD_REQUEST,
            Self::SymbolNotFound { .. } => StatusCode::NOT_FOUND,
            Self::UpstreamTimeout => StatusCode::GATEWAY_TIMEOUT,
        }
    }

    fn error_response(&self) -> HttpResponse {
        // Full diagnostic context server-side; only safe body to client.
        log::warn!(
            "engine error: code={} status={} display={}",
            self.code(),
            self.status_code(),
            self
        );

        HttpResponse::build(self.status_code()).json(ErrorBody {
            error: ErrorDetail {
                code: self.code(),
                message: self.safe_message(),
            },
        })
    }
}
