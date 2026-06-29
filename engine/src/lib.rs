//! ValphaSignet — Data & Compute Engine (Rust + Axum), library crate.
//!
//! Built as a library so the Vercel serverless entry (`api/engine.rs` in the
//! root deploy crate) can wire the engine into the official `vercel_runtime`
//! axum layer. The old self-hosted binary (`main.rs`, axum-server + TLS + WS)
//! was removed when the engine moved onto Vercel Serverless Functions.
//!
//! Architectural contract (must hold at every code path):
//!   1. This service is INTERNAL — it never authenticates end users. The
//!      SvelteKit BFF validates the Clerk JWT and forwards typed requests.
//!   2. The SvelteKit BFF is the ONLY caller of `/quotes`, `/candles`,
//!      `/admin`, and `/cron` routes (bearer-token gated).

// Domain schema (market-data DTOs, error taxonomy, config fields) is defined
// ahead of its handlers; silence dead_code until everything is wired.
#![allow(dead_code)]

pub mod auth;
pub mod cache;
pub mod clerk;
pub mod config;
pub mod db;
pub mod domain;
pub mod error;
pub mod market_hours;
pub mod routes;
pub mod sources;
pub mod state;

/// Install the process-level rustls CryptoProvider.
///
/// rustls 0.23 requires a default CryptoProvider before any TLS client
/// (reqwest `rustls-tls`, sqlx `runtime-tokio-rustls`) is used. aws-lc-rs is
/// the provider reqwest pulls in. Calling this more than once is a no-op (the
/// second `install_default` returns `Err`, which we ignore).
///
/// Must run once at cold start, before any HTTPS request is made. Called from
/// the serverless entry in `api/engine.rs`.
pub fn install_crypto_provider() {
    let _ = rustls::crypto::aws_lc_rs::default_provider().install_default();
}

/// Initialise structured logging (`RUST_LOG` controls verbosity). Safe to call
/// once per instance; a second call returns `Err` which we ignore.
pub fn init_tracing() {
    let _ = tracing_subscriber::fmt()
        .with_env_filter(tracing_subscriber::EnvFilter::from_default_env())
        .try_init();
}
