//! Route registration. Kept central so the URL surface is auditable in one
//! place and the architectural contract (what the Go gateway may call) is
//! obvious.

use actix_web::web;

pub mod health;
pub mod portfolio;
pub mod ws;

pub fn configure(cfg: &mut web::ServiceConfig) {
    cfg.service(health::live)
        .service(health::ready)
        .service(portfolio::stats)
        .service(ws::market_data);
}
