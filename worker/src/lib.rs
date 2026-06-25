//! ValphaSignet engine — Cloudflare Worker entry (wasm32-unknown-unknown).
//!
//! Hosts the axum engine on `*.workers.dev` with ~0ms cold starts. The engine
//! library (`valphasignet-engine`) is wired in once its trait-seam refactor
//! lands; until then this entry serves a `/healthz` + `/d1` probe so the
//! D1 binding + axum bridge are independently verifiable.
//!
//! ## The Send constraint (important)
//!
//! axum's `Handler` trait requires the response future to be `Send`. Worker
//! I/O (D1, `worker::Fetch`) yields `!Send` futures because `JsFuture` is
//! `Rc`-based. Every handler that does I/O must therefore return a future
//! wrapped by [`send_fut`] (or the `wasm_handler!` helper added later). This
//! is sound: a Worker isolate is single-threaded, so the future never actually
//! crosses threads.

use std::future::Future;
use std::pin::Pin;
use std::sync::Arc;
use std::task::{Context as TaskContext, Poll};

use axum::{extract::State, routing::get, Router};
use tower_service::Service;
use worker::*;

/// Wrap a `!Send` future as `Send`.
///
/// SOUND on Workers: each isolate runs on a single thread, so the wrapped
/// future is never moved across threads. Would be UB on a multi-threaded
/// runtime — do not reuse outside wasm32.
pub fn send_fut<F, T>(fut: F) -> SendFut<T>
where
    F: Future<Output = T> + 'static,
{
    SendFut(Box::pin(fut))
}

/// `Send`-asserting pinned future. See [`send_fut`].
pub struct SendFut<T>(Pin<Box<dyn Future<Output = T>>>);

unsafe impl<T> Send for SendFut<T> {}

impl<T> Future for SendFut<T> {
    type Output = T;
    fn poll(self: Pin<&mut Self>, cx: &mut TaskContext<'_>) -> Poll<T> {
        self.get_mut().0.as_mut().poll(cx)
    }
}

/// Shared state cloned into every handler via `axum::extract::State`.
#[derive(Clone)]
struct AppState {
    /// D1 binding handle (`Send + Sync` per the worker crate). None when the
    /// `DB` binding is absent, so `/healthz` still works without a database.
    d1: Option<Arc<D1Database>>,
}

fn router(env: &Env) -> Router {
    let d1 = env.d1("DB").ok().map(Arc::new);
    Router::new()
        .route("/healthz", get(health))
        .route("/d1", get(d1_probe))
        .with_state(AppState { d1 })
}

async fn health() -> &'static str {
    "ok"
}

#[derive(serde::Deserialize)]
struct OneRow {
    one: i64,
}

/// Probe: read one row from D1. Proves `prepare().first()` works in WASM.
fn d1_probe(State(state): State<AppState>) -> SendFut<String> {
    send_fut(async move {
        let Some(d1) = state.d1.as_ref() else {
            return "d1 binding not configured".to_string();
        };
        match d1.prepare("SELECT 1 AS one").first::<OneRow>(None).await {
            Ok(Some(r)) => format!("one={}", r.one),
            Ok(None) => "no rows".to_string(),
            Err(e) => format!("d1 error: {e:?}"),
        }
    })
}

#[event(fetch)]
async fn fetch(
    req: HttpRequest,
    env: Env,
    _ctx: Context,
) -> Result<axum::http::Response<axum::body::Body>> {
    console_error_panic_hook::set_once();
    Ok(router(&env).call(req).await?)
}
