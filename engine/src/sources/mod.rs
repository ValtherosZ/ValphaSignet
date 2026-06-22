//! Upstream market-data providers.
//!
//! Each provider (Finnhub first; Yahoo / FMP later) lives in its own submodule
//! behind a provider-specific client struct. A common [`Provider`] trait will
//! be introduced once a second provider is added — until then each client is
//! imported directly by the routes that consume it.

pub mod finnhub;
