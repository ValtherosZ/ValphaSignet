//! ValphaSignet — Data & Compute Engine (Rust + Axum)
//!
//! Internal microservice responsible for:
//!   - Heavy financial computations (indicators, portfolio math)
//!   - Portfolio-stats aggregation
//!   - High-frequency real-time market-data streaming over WebSocket
//!
//! Architectural contract (must hold at every code path):
//!   1. This service is INTERNAL — it never authenticates end users. The Go
//!      API Gateway validates the Clerk JWT and forwards typed requests.
//!   2. The TanStack Start BFF MUST NOT call this service directly.
//!   3. When TLS material is provided, HTTP/2 is negotiated via ALPN (h2).

// Domain schema (market-data DTOs, WS protocol, error taxonomy, config
// fields) is defined ahead of its handlers; silence dead_code until wired.
#![allow(dead_code)]

use std::sync::Arc;
use std::time::Duration;

use axum::extract::DefaultBodyLimit;
use axum_server::tls_rustls::RustlsConfig;
use axum_server::Handle;
use tower_http::normalize_path::NormalizePathLayer;
use tower_http::trace::TraceLayer;
use tracing_subscriber::EnvFilter;

mod auth;
mod cache;
mod config;
mod db;
mod domain;
mod error;
mod market_hours;
mod routes;
mod sources;
mod state;

use crate::{config::Settings, state::AppState};

fn main() -> std::io::Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(EnvFilter::from_default_env())
        .init();

    // rustls 0.23 requires a process-level CryptoProvider before any
    // ServerConfig::builder() call (config.rs::tls_server_config). Without
    // this, enabling ENGINE_TLS_CERT/ENGINE_TLS_KEY panics at runtime with
    // "no process-level default CryptoProvider available". aws-lc-rs is the
    // provider reqwest pulls in via its `rustls-tls` feature.
    rustls::crypto::aws_lc_rs::default_provider()
        .install_default()
        .map_err(|_| {
            tracing::error!("fatal: failed to install rustls crypto provider");
            std::io::Error::new(
                std::io::ErrorKind::InvalidInput,
                "rustls crypto provider already installed",
            )
        })?;

    let settings = Settings::load().map_err(|e| {
        tracing::error!("fatal: invalid configuration: {e}");
        std::io::Error::new(std::io::ErrorKind::InvalidInput, e.to_string())
    })?;

    tracing::info!(
        "valphasignet-engine starting — bind={} tls_enabled={} workers={}",
        settings.bind_addr,
        settings.tls_enabled(),
        settings.worker_count,
    );

    let bind_addr = settings.bind_addr;
    let worker_count = settings.worker_count;
    let tls_config = settings.tls_server_config().map_err(|e| {
        tracing::error!("fatal: TLS init failed: {e}");
        std::io::Error::new(std::io::ErrorKind::InvalidInput, e.to_string())
    })?;

    // A dedicated multi-thread runtime mirrors actix's `.workers(n)`: the
    // worker count is driven by ENGINE_WORKERS instead of defaulting to the
    // CPU count (which the `#[tokio::main]` macro would do).
    let runtime = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(worker_count)
        .enable_all()
        .build()?;

    runtime.block_on(async move {
        // AppState::new is async because it acquires the Postgres pool. Must
        // therefore live inside this block_on, not at the top of main().
        let state = Arc::new(AppState::new(settings).await);

        // Layer order: the LAST `.layer()` is outermost.
        //   - DefaultBodyLimit caps body-consuming extractors at 1 MiB
        //     (replaces actix's `JsonConfig::limit(1024 * 1024)`).
        //   - TraceLayer emits per-request spans at INFO, replacing actix's
        //     `middleware::Logger::default()`.
        //   - NormalizePathLayer strips trailing slashes BEFORE routing, so
        //     `/healthz/` matches the `/healthz` route. It must be outermost;
        //     a path-mutating layer applied after routing would never run.
        let app = routes::router(state)
            .layer(DefaultBodyLimit::max(1024 * 1024))
            .layer(TraceLayer::new_for_http())
            .layer(NormalizePathLayer::trim_trailing_slash());

        let handle = Handle::new();

        // Graceful shutdown: a SIGINT triggers a 30s drain window for
        // in-flight requests (replaces actix's `.shutdown_timeout(30)`).
        let shutdown_handle = handle.clone();
        tokio::spawn(async move {
            if tokio::signal::ctrl_c().await.is_ok() {
                tracing::info!("SIGINT received, initiating graceful shutdown");
                shutdown_handle.graceful_shutdown(Some(Duration::from_secs(30)));
            }
        });

        tracing::info!("valphasignet-engine listening on {}", bind_addr);

        // HTTP/2 negotiation requires TLS with ALPN advertising h2. The
        // ServerConfig built in config.rs sets alpn_protocols to
        // ["h2","http/1.1"]; RustlsConfig::from_config preserves it verbatim
        // (axum-server does not override ALPN). See axum-server TLS docs.
        match tls_config {
            Some(tls) => {
                axum_server::bind_rustls(bind_addr, RustlsConfig::from_config(Arc::new(tls)))
                    .handle(handle)
                    .serve(app.into_make_service())
                    .await
            }
            None => {
                axum_server::bind(bind_addr)
                    .handle(handle)
                    .serve(app.into_make_service())
                    .await
            }
        }
    })
}
