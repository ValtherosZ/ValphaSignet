//! Bearer-token auth middleware.
//!
//! Two trust boundaries:
//!
//! | Audience        | Routes                  | Secret env var          |
//! |-----------------|-------------------------|-------------------------|
//! | Vercel Cron     | `POST /cron/*`          | `CRON_SECRET`           |
//! | SvelteKit BFF   | `GET /quotes/*`,        | `INTERNAL_API_SECRET`   |
//! |                 | `GET /candles/*`,       |                         |
//! |                 | `POST /admin/*`         |                         |
//!
//! The SvelteKit BFF must call from server-side code only (SvelteKit
//! `+server.ts` files) — `INTERNAL_API_SECRET` is NEVER exposed to the
//! browser. End-user auth (Clerk JWT) is validated by SvelteKit before it
//! proxies to the engine; the engine trusts the BFF.
//!
//! ## Constant-time comparison
//!
//! Bearer tokens are compared with [`subtle::ConstantTimeEq`] to avoid timing
//! oracles. When lengths differ we still run a full comparison so an attacker
//! can't infer prefix length from response timing.

use std::sync::Arc;

use axum::body::Body;
use axum::extract::State;
use axum::http::{header, HeaderMap, Request, StatusCode};
use axum::middleware::Next;
use axum::response::Response;
use subtle::ConstantTimeEq;

use crate::clerk::ClerkAuth;

/// Shared secret string passed as axum middleware state. `Arc<str>` is cheap
/// to clone and avoids a heap allocation per request.
pub type Secret = Arc<str>;

/// Constant-time byte slice comparison. Length-safe: when lengths differ we
/// still do a comparison (against the first `min(a.len(), b.len())` bytes)
/// so the wall-clock time doesn't leak `b.len()`.
fn ct_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        // Compare what we can to keep the timing profile uniform, then
        // discard the result. ConstantTimeEq panics on length mismatch, so
        // we truncate to the shorter slice.
        let n = a.len().min(b.len());
        let _ = a[..n].ct_eq(&b[..n]);
        return false;
    }
    bool::from(a.ct_eq(b))
}

/// Extract the bearer token from an `Authorization: Bearer <token>` header.
/// Returns `None` if the header is missing, malformed, or non-UTF-8. Accepts
/// case-insensitive `Bearer` prefix per RFC 6750 §2.1.
fn extract_bearer(headers: &HeaderMap) -> Option<&str> {
    let raw = headers.get(header::AUTHORIZATION)?;
    let s = raw.to_str().ok()?;
    // RFC 6750: scheme is case-insensitive. Check prefix on lowercased copy,
    // then slice the original (case-preserved) string at the prefix boundary.
    let lower = s.to_ascii_lowercase();
    let rest = lower.strip_prefix("bearer ")?;
    // The token in the original string starts at the same byte offset as in
    // the lowercased version (all-ASCII prefix => byte offsets are identical).
    let prefix_len = s.len() - rest.len();
    let token = s[prefix_len..].trim_start();
    if token.is_empty() {
        None
    } else {
        Some(token)
    }
}

/// Verify the request's Bearer token against `expected`. Returns `true` only
/// on exact match. Safe to call from any sync context; comparisons are
/// constant-time.
pub fn verify_bearer(headers: &HeaderMap, expected: &Secret) -> bool {
    let Some(token) = extract_bearer(headers) else {
        return false;
    };
    ct_eq(token.as_bytes(), expected.as_bytes())
}

/// Middleware: require a bearer token matching the [`Secret`] in state. Used
/// for both `/cron/*` (state = `CRON_SECRET`) and `/admin/*` /
/// `/quotes/*` / `/candles/*` (state = `INTERNAL_API_SECRET`). The two call
/// sites pass different secrets via `from_fn_with_state`, allowing them to be
/// rotated independently.
pub async fn require_secret(
    State(expected): State<Secret>,
    headers: HeaderMap,
    req: Request<Body>,
    next: Next,
) -> Result<Response, StatusCode> {
    if verify_bearer(&headers, &expected) {
        Ok(next.run(req).await)
    } else {
        Err(StatusCode::UNAUTHORIZED)
    }
}

/// Alias used as `from_fn_with_state(internal_secret, auth::require_internal)`
/// on routes called by the SvelteKit BFF.
pub use require_secret as require_internal;

/// Alias used as `from_fn_with_state(cron_secret, auth::require_cron)` on
/// routes called by Vercel Cron.
pub use require_secret as require_cron;

/// The authenticated end-user, injected into request extensions when a Clerk
/// JWT is verified. Handlers read it via `Option<axum::Extension<AuthUser>>`
/// -- axum makes `Option<E>` an optional extractor, so the same handler serves
/// both the BFF-secret path (no `AuthUser`) and the browser-JWT path.
#[derive(Clone, Debug)]
pub struct AuthUser {
	/// Clerk user id from the JWT `sub` claim.
	pub user_id: Arc<str>,
}

/// Middleware: require a valid Clerk session JWT. On success the verified
/// user id is attached to request extensions as [`AuthUser`]. Used only when
/// the data routes are wired for JWT-only auth.
pub async fn require_clerk(
	State(clerk): State<Arc<ClerkAuth>>,
	headers: HeaderMap,
	mut req: Request<Body>,
	next: Next,
) -> Result<Response, StatusCode> {
	let Some(token) = extract_bearer(&headers) else {
		return Err(StatusCode::UNAUTHORIZED);
	};
	match clerk.verify(token).await {
		Ok(claims) => {
			req.extensions_mut().insert(AuthUser {
				user_id: Arc::from(claims.sub),
			});
			Ok(next.run(req).await)
		}
		Err(e) => {
			tracing::warn!(error = ?e, "clerk jwt rejected");
			Err(StatusCode::UNAUTHORIZED)
		}
	}
}

/// State for the dual-auth middleware. Accepts EITHER a matching shared
/// secret (the SvelteKit BFF, server-to-server) OR a verifiable Clerk JWT
/// (browser, direct-to-engine). Passed via `from_fn_with_state`.
#[derive(Clone)]
pub struct DualAuth {
	/// Shared secret for the BFF audience.
	pub internal: Secret,
	/// Clerk JWT verifier (RS256/JWKS).
	pub clerk: Arc<ClerkAuth>,
}

/// Middleware: accept EITHER a matching `INTERNAL_API_SECRET` bearer OR a
/// valid Clerk JWT. The BFF (secret) path does NOT set [`AuthUser`]; the
/// browser (JWT) path does, so handlers that need the end-user id can read
/// it from extensions and fall back to the request body for the BFF path.
pub async fn require_internal_or_clerk(
	State(dual): State<DualAuth>,
	headers: HeaderMap,
	mut req: Request<Body>,
	next: Next,
) -> Result<Response, StatusCode> {
	// Fast path: shared secret (constant-time compare, no async work).
	if verify_bearer(&headers, &dual.internal) {
		return Ok(next.run(req).await);
	}
	// Otherwise try a Clerk JWT.
	if let Some(token) = extract_bearer(&headers) {
		if let Ok(claims) = dual.clerk.verify(token).await {
			req.extensions_mut().insert(AuthUser {
				user_id: Arc::from(claims.sub),
			});
			return Ok(next.run(req).await);
		}
	}
	Err(StatusCode::UNAUTHORIZED)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_headers(token: Option<&str>) -> HeaderMap {
        let mut h = HeaderMap::new();
        if let Some(t) = token {
            h.insert(
                header::AUTHORIZATION,
                format!("Bearer {t}").parse().unwrap(),
            );
        }
        h
    }

    fn secret(s: &str) -> Secret {
        Arc::<str>::from(s)
    }

    #[test]
    fn matching_token_is_accepted() {
        let h = make_headers(Some("abc123"));
        assert!(verify_bearer(&h, &secret("abc123")));
    }

    #[test]
    fn mismatched_token_is_rejected() {
        let h = make_headers(Some("abc123"));
        assert!(!verify_bearer(&h, &secret("xyz789")));
    }

    #[test]
    fn missing_header_is_rejected() {
        let h = HeaderMap::new();
        assert!(!verify_bearer(&h, &secret("abc123")));
    }

    #[test]
    fn malformed_header_is_rejected() {
        let mut h = HeaderMap::new();
        h.insert(header::AUTHORIZATION, "Basic dXNlcjpwYXNz".parse().unwrap());
        assert!(!verify_bearer(&h, &secret("abc123")));
    }

    #[test]
    fn empty_token_is_rejected() {
        let mut h = HeaderMap::new();
        h.insert(header::AUTHORIZATION, "Bearer ".parse().unwrap());
        assert!(!verify_bearer(&h, &secret("abc123")));
    }

    #[test]
    fn case_insensitive_scheme_is_accepted() {
        let mut h = HeaderMap::new();
        // "bearer" lowercase — RFC 6750 compliant.
        h.insert(header::AUTHORIZATION, "bearer abc123".parse().unwrap());
        assert!(verify_bearer(&h, &secret("abc123")));
    }

    #[test]
    fn different_length_token_is_rejected() {
        let h = make_headers(Some("short"));
        assert!(!verify_bearer(&h, &secret("muchlongersecret")));
    }

    #[test]
    fn ct_eq_handles_empty_slices() {
        assert!(ct_eq(b"", b""));
        assert!(!ct_eq(b"", b"a"));
        assert!(!ct_eq(b"a", b""));
    }
}
