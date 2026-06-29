//! Vercel Serverless Function entry for the ValphaSignet engine.
//!
//! Vercel compiles each `api/*.rs` into its own Lambda function; this file is
//! the single function. Its `#[tokio::main]` runs once per instance (cold
//! start), builds the engine `AppState`, and hands the resulting axum router
//! to `vercel_runtime::run`, which keeps the instance warm to handle many
//! invocations.
//!
//! Routing: the Vercel rewrite `/engine/(.*) -> /api/engine` preserves the
//! original request path, so the function receives e.g. `/engine/quotes/batch`
//! and `Router::nest("/engine", ...)` matches it while the engine's route
//! definitions stay prefix-free.

use std::sync::Arc;

use tower::ServiceBuilder;
use vercel_runtime::axum::VercelLayer;

use valphasignet_engine::config::Settings;
use valphasignet_engine::routes;
use valphasignet_engine::state::AppState;

#[tokio::main]
async fn main() -> Result<(), vercel_runtime::Error> {
    // rustls 0.23 needs a process-level CryptoProvider before any TLS client
    // (reqwest rustls-tls, sqlx runtime-tokio-rustls) is used. Idempotent.
    valphasignet_engine::install_crypto_provider();
    valphasignet_engine::init_tracing();

    let settings = Settings::load().unwrap_or_else(|e| {
        // Genuinely fatal — every setting has a safe default today, so this
        // only triggers on an unreachable logic error. Surface to Vercel logs.
        panic!("valphasignet-engine: invalid configuration: {e}");
    });

    // AppState::new acquires the Postgres pool and is async; it runs once per
    // instance here. Subsequent warm invocations reuse this Arc.
    let state = Arc::new(AppState::new(settings).await);

    // Force Vercel cache bust + runtime version visibility.
    // Vercel's Rust function cache keys on this entry file's hash — any
    // engine/src/*.rs change MUST be accompanied by a version bump in
    // Cargo.toml to trigger a cargo rebuild (otherwise the stale binary
    // is restored from the previous deployment's build cache).
    tracing::info!(
        "Engine startup — version {}",
        env!("CARGO_PKG_VERSION")
    );

    let router = axum::Router::new().nest("/engine", routes::router(state));

    let app = ServiceBuilder::new()
        .layer(VercelLayer::new())
        .service(router);

    vercel_runtime::run(app).await
}
