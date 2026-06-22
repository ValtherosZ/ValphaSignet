//! Environment-driven configuration.
//!
//! All settings have safe defaults for local development. Production values
//! are injected via environment variables (Cloud Run / container env).

use std::{net::SocketAddr, path::PathBuf, time::Duration};

use rustls::ServerConfig;
use rustls_pki_types::PrivateKeyDer;

use crate::error::EngineError;

const DEFAULT_BIND_ADDR: &str = "127.0.0.1:8789";
const DEFAULT_WORKER_COUNT: usize = 4;

#[derive(Debug, Clone)]
pub struct Settings {
    /// Socket address the server binds to (e.g. "0.0.0.0:8789").
    pub bind_addr: SocketAddr,

    /// Optional TLS cert/key paths. When BOTH are present, HTTP/2 is
    /// negotiated via ALPN. Omit both for cleartext HTTP/1.1 dev mode.
    pub tls_cert: Option<PathBuf>,
    pub tls_key: Option<PathBuf>,

    /// Tokio worker threads.
    pub worker_count: usize,

    /// Upstream market-data provider (Finnhub) base URL + key.
    pub finnhub_base_url: String,
    pub finnhub_api_key: Option<String>,

    /// Postgres connection string for the `cached_quotes` store. Required
    /// for `/quotes/*` and `/cron/*` endpoints; absence causes
    /// [`AppState::new`](crate::state::AppState::new) to fail at boot.
    pub database_url: Option<String>,

    /// Shared secret for Vercel Cron → engine calls on `/cron/*`.
    pub cron_secret: Option<String>,

    /// Shared secret for SvelteKit BFF → engine calls on `/quotes/*`,
    /// `/candles/*`, `/admin/*`. Distinct from `cron_secret` so the two
    /// audiences can be rotated independently.
    pub internal_api_secret: Option<String>,

    /// Request budget for upstream provider calls.
    pub upstream_timeout: Duration,
}

impl Settings {
    pub fn load() -> Result<Self, EngineError> {
        let bind_addr: SocketAddr = std::env::var("ENGINE_BIND_ADDR")
            .unwrap_or_else(|_| DEFAULT_BIND_ADDR.to_string())
            .parse()
            .map_err(|e| EngineError::Config(format!("invalid ENGINE_BIND_ADDR: {e}")))?;

        let tls_cert = std::env::var("ENGINE_TLS_CERT").ok().map(PathBuf::from);
        let tls_key = std::env::var("ENGINE_TLS_KEY").ok().map(PathBuf::from);
        if tls_cert.is_some() ^ tls_key.is_some() {
            return Err(EngineError::Config(
                "ENGINE_TLS_CERT and ENGINE_TLS_KEY must be set together".into(),
            ));
        }

        let worker_count = std::env::var("ENGINE_WORKERS")
            .ok()
            .and_then(|v| v.parse().ok())
            .unwrap_or(DEFAULT_WORKER_COUNT);

        let upstream_timeout = Duration::from_secs(
            std::env::var("ENGINE_UPSTREAM_TIMEOUT_SECS")
                .ok()
                .and_then(|v| v.parse().ok())
                .unwrap_or(8),
        );

        Ok(Self {
            bind_addr,
            tls_cert,
            tls_key,
            worker_count,
            finnhub_base_url: std::env::var("FINNHUB_BASE_URL")
                .unwrap_or_else(|_| "https://finnhub.io/api/v1".into()),
            finnhub_api_key: std::env::var("FINNHUB_API_KEY").ok(),
            database_url: std::env::var("DATABASE_URL").ok(),
            cron_secret: std::env::var("CRON_SECRET").ok(),
            internal_api_secret: std::env::var("INTERNAL_API_SECRET").ok(),
            upstream_timeout,
        })
    }

    pub fn tls_enabled(&self) -> bool {
        self.tls_cert.is_some() && self.tls_key.is_some()
    }

    /// Build a rustls ServerConfig advertising h2 via ALPN.
    /// Returns `Ok(None)` when no TLS material is configured (cleartext dev mode).
    pub fn tls_server_config(&self) -> Result<Option<ServerConfig>, EngineError> {
        let (Some(cert_path), Some(key_path)) = (&self.tls_cert, &self.tls_key) else {
            return Ok(None);
        };

        let certs = load_certs(cert_path)?;
        let key = load_key(key_path)?;

        let mut config = ServerConfig::builder()
            .with_no_client_auth()
            .with_single_cert(certs, key)
            .map_err(|e| EngineError::Config(format!("rustls config: {e}")))?;

        // ALPN must advertise h2 first; http/1.1 as fallback for WS upgrades.
        config.alpn_protocols = vec![b"h2".to_vec(), b"http/1.1".to_vec()];
        Ok(Some(config))
    }
}

fn load_certs(path: &PathBuf) -> Result<Vec<rustls_pki_types::CertificateDer<'static>>, EngineError> {
    use std::io::BufReader;
    let file = std::fs::File::open(path)
        .map_err(|e| EngineError::Config(format!("open cert {}: {e}", path.display())))?;
    let mut reader = BufReader::new(file);
    let certs = rustls_pemfile::certs(&mut reader)
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| EngineError::Config(format!("parse cert: {e}")))?;
    if certs.is_empty() {
        return Err(EngineError::Config("no certs found in cert file".into()));
    }
    Ok(certs)
}

fn load_key(path: &PathBuf) -> Result<PrivateKeyDer<'static>, EngineError> {
    use std::io::BufReader;
    let file = std::fs::File::open(path)
        .map_err(|e| EngineError::Config(format!("open key {}: {e}", path.display())))?;
    let mut reader = BufReader::new(file);
    // rustls-pemfile 2.x: private_key() returns the first supported key form
    // (PKCS#8, PKCS#1, or Sec1) as a PrivateKeyDer, if present.
    rustls_pemfile::private_key(&mut reader)
        .map_err(|e| EngineError::Config(format!("parse key: {e}")))?
        .ok_or_else(|| EngineError::Config("no private key found in key file".into()))
}
