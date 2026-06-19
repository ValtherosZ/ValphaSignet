//! ValphaSignet — Data & Compute Engine (Rust + Actix Web)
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

use actix_web::{middleware, web, App, HttpServer};

mod config;
mod domain;
mod error;
mod routes;
mod state;

use crate::{config::Settings, state::AppState};

#[actix_web::main]
async fn main() -> std::io::Result<()> {
    env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("info")).init();

    // rustls 0.23 requires a process-level CryptoProvider before any
    // ServerConfig::builder() call (config.rs::tls_server_config). Without
    // this, enabling ENGINE_TLS_CERT/ENGINE_TLS_KEY panics at runtime with
    // "no process-level default CryptoProvider available". aws-lc-rs is the
    // provider reqwest pulls in via its `rustls-tls` feature.
    let _ = rustls::crypto::aws_lc_rs::default_provider()
        .install_default()
        .map_err(|_| {
            log::error!("fatal: failed to install rustls crypto provider");
            std::io::Error::new(
                std::io::ErrorKind::InvalidInput,
                "rustls crypto provider already installed",
            )
        })?;

    let settings = Settings::load().map_err(|e| {
        log::error!("fatal: invalid configuration: {e}");
        std::io::Error::new(std::io::ErrorKind::InvalidInput, e.to_string())
    })?;

    log::info!(
        "valphasignet-engine starting — bind={} tls_enabled={} workers={}",
        settings.bind_addr,
        settings.tls_enabled(),
        settings.worker_count,
    );

    let bind_addr = settings.bind_addr;
    let worker_count = settings.worker_count;
    let tls_config = settings.tls_server_config().map_err(|e| {
        log::error!("fatal: TLS init failed: {e}");
        std::io::Error::new(std::io::ErrorKind::InvalidInput, e.to_string())
    })?;

    let state = web::Data::new(AppState::new(settings));

    let server_builder = HttpServer::new(move || {
        App::new()
            .wrap(middleware::Logger::default())
            .wrap(middleware::NormalizePath::trim())
            .app_data(state.clone())
            .app_data(web::JsonConfig::default().limit(1024 * 1024))
            .configure(routes::configure)
    })
    .workers(worker_count)
    .shutdown_timeout(30);

    // HTTP/2 negotiation requires TLS with ALPN advertising h2.
    // See https://actix.rs/docs/http2.
    let server = match tls_config {
        Some(tls) => server_builder.bind_rustls_0_23(bind_addr, tls)?.run(),
        None => server_builder.bind(bind_addr)?.run(),
    };

    log::info!("valphasignet-engine listening on {}", bind_addr);
    server.await
}
