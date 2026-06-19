# ValphaSignet Engine

Internal Rust + Actix Web microservice for heavy financial compute and
real-time market-data streaming. Per the ValpaSignet architecture:

- The **TanStack Start BFF never** calls this service directly.
- The **Go API gateway** proxies here over HTTP/2 (TLS, ALPN `h2`).
- Responsibilities: portfolio-stats aggregation, indicator math,
  trade-tick fan-out over WebSocket.

## Run

```bash
# 1. Rust toolchain (one time).
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh

# 2. Local dev (HTTP/1.1, no TLS).
cp .env.example .env
cargo run

# 3. Local HTTP/2 with TLS (self-signed).
openssl req -x509 -newkey rsa:4096 -nodes \
  -keyout certs/key.pem -out certs/cert.pem \
  -days 365 -subj '/CN=localhost'
ENGINE_TLS_CERT=certs/cert.pem ENGINE_TLS_KEY=certs/key.pem cargo run
```

Default bind: `127.0.0.1:8789`.

## Endpoints

| Method | Path                  | Purpose                                  |
|--------|-----------------------|------------------------------------------|
| GET    | `/healthz`            | Liveness                                 |
| GET    | `/readyz`             | Readiness (upstream reachability)        |
| GET    | `/api/portfolio-stats`| Heavy portfolio aggregation              |
| GET    | `/ws/market-data`     | Real-time trade-tick stream (WebSocket)  |

## Error contract

All errors return a unified JSON envelope, mirrored exactly by the Go
gateway when proxying to the BFF:

```json
{ "error": { "code": "BAD_REQUEST", "message": "invalid request: field `positions`" } }
```

Stable codes: `BAD_REQUEST`, `SYMBOL_NOT_FOUND`, `UPSTREAM_TIMEOUT`,
`ENGINE_CONFIG`, `INTERNAL`. Internal/Config failures never leak
specifics — only the safe generic message is sent to the client.

## Layout

```
src/
├── main.rs        # bootstrap: rustls HTTP/2, graceful shutdown
├── config.rs      # env-driven settings + TLS material loading
├── state.rs       # AppState (pooled upstream client, settings)
├── error.rs       # ResponseError + derive_more domain enum
├── domain.rs      # DTOs (authoritative Go <-> Rust contract)
└── routes/
    ├── health.rs   # /healthz /readyz
    ├── portfolio.rs# /api/portfolio-stats (heavy compute)
    └── ws.rs       # /ws/market-data (real-time fan-out)
```
