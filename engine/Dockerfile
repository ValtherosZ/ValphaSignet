# syntax=docker/dockerfile:1.6
# Multi-stage build using cargo-chef for dependency layer caching.
#   Stage 1 (chef):     base image with cargo-chef installed
#   Stage 2 (planner):  reads Cargo.toml/Cargo.lock, emits recipe.json
#   Stage 3 (builder):  cooks dependencies from recipe, then builds the binary
#   Stage 4 (runtime):  slim Debian + ca-certificates + binary only
#
# The cargo-chef split means changing application code does NOT invalidate
# the cached dependency layer — only changes to Cargo.toml/Cargo.lock do.
# On a clean build this is ~6 minutes; on an incremental build it's <30s.

FROM rust:1.96-slim-bookworm AS chef
RUN cargo install cargo-chef --locked
WORKDIR /app

FROM chef AS planner
COPY engine/ .
RUN cargo chef prepare --recipe-path recipe.json

FROM chef AS builder
COPY --from=planner /app/recipe.json recipe.json
# Build dependencies first — this layer is cached across app-code changes.
RUN cargo chef cook --release --recipe-path recipe.json
COPY engine/ .
RUN cargo build --release --bin valphasignet-engine

FROM debian:bookworm-slim AS runtime
WORKDIR /app
# ca-certificates is required for reqwest's rustls TLS chain validation when
# calling Finnhub and Supabase. No other runtime deps — the binary is
# statically linked against the Rust stdlib and dynamically links only libc
# (provided by debian:bookworm-slim).
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Non-root user for defense-in-depth. Fly.io's firecracker VM enforces
# isolation at the hypervisor level, but running as non-root inside the
# container limits blast radius if a vulnerability escapes the runtime.
RUN useradd --create-home --uid 10001 engine
USER engine

COPY --from=builder /app/target/release/valphasignet-engine /usr/local/bin/valphasignet-engine

EXPOSE 8789
ENTRYPOINT ["/usr/local/bin/valphasignet-engine"]
