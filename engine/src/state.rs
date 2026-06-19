//! Shared application state, cloned cheaply via `web::Data<Arc<AppState>>`
//! into every worker thread. Holds long-lived resources: the connection-
//! pooled upstream HTTP client and the runtime settings.

use std::sync::Arc;

use crate::config::Settings;

pub struct AppState {
    pub settings: Settings,
    pub upstream: reqwest::Client,
}

impl AppState {
    pub fn new(settings: Settings) -> Self {
        let upstream = reqwest::Client::builder()
            .pool_max_idle_per_host(32)
            .tcp_nodelay(true)
            .timeout(settings.upstream_timeout)
            .user_agent(concat!(
                "ValphaSignet-Engine/",
                env!("CARGO_PKG_VERSION"),
            ))
            .build()
            .expect("reqwest client builder must not fail with valid settings");

        Self { settings, upstream }
    }
}

/// Convenience alias used in handler signatures.
pub type SharedState = Arc<AppState>;
