//! Clerk session JWT verification (RS256 via JWKS).
//!
//! Enables browser-direct engine calls: the SvelteKit client obtains a Clerk
//! session token (`clerk.session.getToken()`) and sends it as
//! `Authorization: Bearer <jwt>`. The engine verifies the signature locally
//! against Clerk's cached JWKS -- no per-request Clerk API call, so the
//! end-user auth cost is ~1ms after the first cold-instance JWKS fetch.
//!
//! ## Caching
//!
//! The JWKS document is cached for ~1h in a `tokio::Mutex`. On a token whose
//! `kid` is absent from the cached set (Clerk rotated a key), the cache is
//! invalidated and re-fetched once before giving up.
//!
//! ## Claims enforced
//!
//! - Signature (RS256) against the `kid`-matched JWK.
//! - `exp` (via `jsonwebtoken::Validation`, which defaults to `validate_exp`).
//! - `azp` (authorized party) when `CLERK_AUTHORIZED_PARTY` is set -- binds the
//!   token to the expected origin.

use std::sync::Arc;
use std::time::{Duration, Instant};

use jsonwebtoken::{
    decode, decode_header, Algorithm, DecodingKey, TokenData, Validation,
};
use serde::Deserialize;
use tokio::sync::Mutex;

/// How long a fetched JWKS is considered fresh before a background re-fetch.
const JWKS_TTL: Duration = Duration::from_secs(3600);

/// Verified Clerk claims the engine cares about. `exp` is enforced by
/// `jsonwebtoken`'s `Validation`; we only read identity + audience fields.
#[derive(Clone, Debug, Deserialize)]
pub struct ClerkClaims {
    /// Clerk user id, e.g. `user_3DO9...`. Used as the per-request identity.
    pub sub: String,
    /// Authorized party (the origin the token was minted for). Optional claim.
    pub azp: Option<String>,
}

/// One RSA JWK from Clerk's JWKS. Only the RS256 fields we need are decoded.
#[derive(Clone, Debug, Deserialize)]
struct Jwk {
    kid: Option<String>,
    n: String,
    e: String,
}

/// Clerk's JWKS document.
#[derive(Clone, Debug, Default, Deserialize)]
struct JwkSet {
    keys: Vec<Jwk>,
}

/// Errors surfaced by Clerk verification. The auth middleware folds all of
/// these into a single `401 Unauthorized` -- the specifics are logged, never
/// sent to the client (avoids leaking why a token failed).
#[derive(Debug, thiserror::Error)]
pub enum ClerkError {
    #[error("invalid or malformed jwt: {0}")]
    InvalidToken(#[from] jsonwebtoken::errors::Error),
    #[error("jwks fetch failed: {0}")]
    Fetch(String),
    #[error("no matching key for kid {0:?} after refresh")]
    UnknownKid(Option<String>),
    #[error("authorized party (azp) mismatch")]
    AzpMismatch,
}

pub struct ClerkAuth {
    jwks_url: String,
    authorized_party: Option<String>,
    http: reqwest::Client,
    /// (fetched_at, set). `None` = not yet fetched / invalidated.
    jwks: Mutex<Option<(Instant, Arc<JwkSet>)>>,
    /// Test-only seed: returned by `fetch` when `jwks_url` is empty so unit
    /// tests exercise the full verify path without a network.
    #[cfg(test)]
    test_seed: Option<Arc<JwkSet>>,
}

impl ClerkAuth {
    /// Production constructor. `http` is reused from `AppState::upstream` so we
    /// share a connection pool.
    pub fn new(
        jwks_url: String,
        authorized_party: Option<String>,
        http: reqwest::Client,
    ) -> Self {
        Self {
            jwks_url,
            authorized_party,
            http,
            jwks: Mutex::new(None),
            #[cfg(test)]
            test_seed: None,
        }
    }

    /// Verify a bearer token and return the authenticated claims.
    ///
    /// On an unknown `kid` the JWKS is refreshed exactly once and the lookup
    /// retried; a second miss yields [`ClerkError::UnknownKid`].
    pub async fn verify(&self, token: &str) -> Result<ClerkClaims, ClerkError> {
        // Cheap header pre-parse (no signature check) to read `kid`/`alg`.
        let header = decode_header(token)?;
        let kid = header.kid;

        let mut refreshed = false;
        loop {
            let set = self.jwks_get().await?;
            // Match by kid; if the token has no kid (non-standard), fall back to
            // the first key in the set.
            let jwk = set
                .keys
                .iter()
                .find(|k| k.kid == kid)
                .or_else(|| if kid.is_none() { set.keys.first() } else { None });

            if let Some(j) = jwk {
                let key = DecodingKey::from_rsa_components(&j.n, &j.e)?;
                let mut validation = Validation::new(Algorithm::RS256);
				// jsonwebtoken 9.x defaults `validate_aud` to `true` with
				// `aud` (expected audience) = `None`, which rejects ANY token
				// carrying an `aud` claim. Clerk session tokens always
				// include `aud`, so every browser-direct call would 401. We
				// bind the token to our origin via `azp` (authorized party)
				// instead -- Clerk's idiomatic origin pin, enforced
				// explicitly below. Signature (RS256 vs JWKS) + `exp` remain.
				validation.validate_aud = false;
                let TokenData { claims, .. } = decode::<ClerkClaims>(token, &key, &validation)?;

                if let Some(expected) = &self.authorized_party {
                    if claims.azp.as_deref() != Some(expected.as_str()) {
                        tracing::warn!(
                            expected = %expected,
                            got = ?claims.azp,
                            "clerk jwt azp mismatch"
                        );
                        return Err(ClerkError::AzpMismatch);
                    }
                }
                return Ok(claims);
            }

            // No matching key. Refresh once (Clerk may have rotated), then bail.
            if refreshed {
                return Err(ClerkError::UnknownKid(kid.clone()));
            }
            tracing::info!(kid = ?kid, "clerk kid not in JWKS; refreshing");
            self.invalidate().await;
            refreshed = true;
        }
    }

    /// Return a cached JWKS if fresh, else fetch (or fall back to the test
    /// seed when no URL is configured).
    async fn jwks_get(&self) -> Result<Arc<JwkSet>, ClerkError> {
        {
            let guard = self.jwks.lock().await;
            if let Some((fetched_at, set)) = &*guard {
                if fetched_at.elapsed() < JWKS_TTL {
                    return Ok(set.clone());
                }
            }
        }

        let set = self.fetch().await?;
        *self.jwks.lock().await = Some((Instant::now(), set.clone()));
        Ok(set)
    }

    async fn invalidate(&self) {
        *self.jwks.lock().await = None;
    }

    async fn fetch(&self) -> Result<Arc<JwkSet>, ClerkError> {
        #[cfg(test)]
        if self.jwks_url.is_empty() {
            return self
                .test_seed
                .clone()
                .ok_or_else(|| ClerkError::Fetch("no test seed configured".into()));
        }

        let resp = self
            .http
            .get(&self.jwks_url)
            .send()
            .await
            .map_err(|e| ClerkError::Fetch(e.to_string()))?;
        let set: JwkSet = resp
            .json()
            .await
            .map_err(|e| ClerkError::Fetch(e.to_string()))?;
        Ok(Arc::new(set))
    }
}

#[cfg(test)]
impl ClerkAuth {
    /// Build an instance that serves `set` from an in-memory cache (no network).
    fn from_seed(set: JwkSet, authorized_party: Option<String>) -> Self {
        Self {
            jwks_url: String::new(), // empty => fetch() returns the seed
            authorized_party,
            http: reqwest::Client::new(),
            jwks: Mutex::new(Some((Instant::now(), Arc::new(set.clone())))),
            test_seed: Some(Arc::new(set)),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use base64::engine::general_purpose::URL_SAFE_NO_PAD;
    use base64::Engine;
    use jsonwebtoken::{encode, EncodingKey, Header};
    use rand::rngs::OsRng;
    use rsa::pkcs1::EncodeRsaPrivateKey;
    use rsa::traits::PublicKeyParts;
    use rsa::{RsaPrivateKey, RsaPublicKey};
    use serde::Serialize;

    /// A freshly generated RS256 keypair + its JWK form, for minting/verifying
    /// test tokens. 2048-bit because `jsonwebtoken` refuses to sign with
    /// smaller keys (enforced minimum).
    struct TestKey {
        encoding: EncodingKey,
        n: String,
        e: String,
    }

    impl TestKey {
        fn generate(kid: &str) -> (Self, Jwk) {
            let mut rng = OsRng;
            let priv_key = RsaPrivateKey::new(&mut rng, 2048).expect("rsa keygen");
            let pub_key = RsaPublicKey::from(&priv_key);

            let n = URL_SAFE_NO_PAD.encode(pub_key.n().to_bytes_be());
            let e = URL_SAFE_NO_PAD.encode(pub_key.e().to_bytes_be());

            let pem = priv_key
                .to_pkcs1_pem(rsa::pkcs1::LineEnding::LF)
                .expect("pkcs1 pem");
            let encoding = EncodingKey::from_rsa_pem(pem.as_bytes()).expect("encoding key");

            let jwk = Jwk {
                kid: Some(kid.into()),
                n: n.clone(),
                e: e.clone(),
            };
            ((TestKey { encoding, n, e }), jwk)
        }
    }

    #[derive(Serialize)]
    struct ClaimSpec {
        sub: &'static str,
        azp: Option<&'static str>,
        exp: u64,
        /// Audience. Omitted from the serialized JWT when `None` (so legacy
        /// test cases mint tokens without an `aud` claim, matching the prior
        /// shape); set to `Some` to exercise the audience path.
        #[serde(skip_serializing_if = "Option::is_none")]
        aud: Option<&'static str>,
    }

    fn mint(key: &TestKey, kid: &str, claims: ClaimSpec) -> String {
        let mut header = Header::new(Algorithm::RS256);
        header.kid = Some(kid.into());
        encode(&header, &claims, &key.encoding).expect("encode jwt")
    }

    fn now_plus(secs: i64) -> u64 {
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_secs();
        ((now as i64) + secs) as u64
    }

    fn auth_with(jwks_keys: Vec<Jwk>, authorized_party: Option<&str>) -> ClerkAuth {
        ClerkAuth::from_seed(
            JwkSet { keys: jwks_keys },
            authorized_party.map(str::to_string),
        )
    }

    #[tokio::test]
    async fn valid_token_verifies() {
        let (key, jwk) = TestKey::generate("k1");
        let auth = auth_with(vec![jwk], None);
        let token = mint(
            &key,
            "k1",
            ClaimSpec { sub: "user_1", azp: None, exp: now_plus(3600), aud: None },
        );
        let claims = auth.verify(&token).await.expect("valid token");
        assert_eq!(claims.sub, "user_1");
        assert_eq!(claims.azp, None);
    }

    #[tokio::test]
    async fn expired_token_is_rejected() {
        let (key, jwk) = TestKey::generate("k1");
        let auth = auth_with(vec![jwk], None);
        let token = mint(
            &key,
            "k1",
            ClaimSpec { sub: "user_1", azp: None, exp: now_plus(-1000), aud: None },
        );
        assert!(auth.verify(&token).await.is_err());
    }

    #[tokio::test]
    async fn bad_signature_is_rejected() {
        // JWKS advertises signer A; token is signed by signer B with the same kid.
        let (jwks_key, jwk) = TestKey::generate("k1");
        let (signer, _) = TestKey::generate("other");
        let auth = auth_with(vec![jwk], None);
        let token = mint(
            &signer,
            "k1",
            ClaimSpec { sub: "user_1", azp: None, exp: now_plus(3600), aud: None },
        );
        // Signature won't validate against the advertised key.
        let _ = &jwks_key; // silence unused
        assert!(auth.verify(&token).await.is_err());
    }

    #[tokio::test]
    async fn unknown_kid_is_rejected_after_refresh() {
        let (key, _) = TestKey::generate("signer");
        let (other, other_jwk) = TestKey::generate("in-set");
        let auth = auth_with(vec![other_jwk], None);
        let token = mint(
            &key,
            "signer",
            ClaimSpec { sub: "user_1", azp: None, exp: now_plus(3600), aud: None },
        );
        match auth.verify(&token).await {
            Err(ClerkError::UnknownKid(k)) => assert_eq!(k.as_deref(), Some("signer")),
            other => panic!("expected UnknownKid, got {other:?}"),
        }
        let _ = &other;
    }

    #[tokio::test]
    async fn azp_mismatch_is_rejected() {
        let (key, jwk) = TestKey::generate("k1");
        let auth = auth_with(vec![jwk], Some("https://valphasignet.vercel.app"));
        let token = mint(
            &key,
            "k1",
            ClaimSpec {
                sub: "user_1",
                azp: Some("https://evil.example"),
                exp: now_plus(3600),
                aud: None,
            },
        );
        assert!(matches!(
            auth.verify(&token).await,
            Err(ClerkError::AzpMismatch)
        ));
    }

    #[tokio::test]
    async fn azp_match_is_accepted() {
        let (key, jwk) = TestKey::generate("k1");
        let auth = auth_with(vec![jwk], Some("https://valphasignet.vercel.app"));
        let token = mint(
            &key,
            "k1",
            ClaimSpec {
                sub: "user_1",
                azp: Some("https://valphasignet.vercel.app"),
                exp: now_plus(3600),
                aud: None,
            },
        );
        let claims = auth.verify(&token).await.expect("azp ok");
        assert_eq!(claims.sub, "user_1");
    }

    /// Regression: jsonwebtoken 9.x defaults `validate_aud` to `true` with no
    /// expected audience, which rejected any token carrying an `aud` claim.
    /// Clerk session tokens always include `aud`, so every browser-direct
    /// engine call 401'd. With `validate_aud = false` a token shaped like a
    /// real Clerk session token (carrying `aud` + `azp`) must verify.
    #[tokio::test]
    async fn token_with_aud_claim_verifies() {
        let (key, jwk) = TestKey::generate("k1");
        let auth = auth_with(vec![jwk], Some("https://valphasignet.vercel.app"));
        let token = mint(
            &key,
            "k1",
            ClaimSpec {
                sub: "user_1",
                azp: Some("https://valphasignet.vercel.app"),
                exp: now_plus(3600),
                aud: Some("https://valphasignet.vercel.app"),
            },
        );
        let claims = auth.verify(&token).await.expect("token with aud must verify");
        assert_eq!(claims.sub, "user_1");
    }

    /// Integration test for `auth::require_internal_or_clerk`: a valid shared
    /// secret OR a valid Clerk JWT must pass; anything else -> 401.
    #[tokio::test]
    async fn dual_middleware_accepts_secret_or_jwt_else_401() {
        use axum::body::Body;
        use axum::http::{Request, StatusCode};
        use axum::middleware::from_fn_with_state;
        use axum::routing::get;
        use axum::Router;
        use tower::ServiceExt;

        let (key, jwk) = TestKey::generate("k1");
        let clerk = ClerkAuth::from_seed(JwkSet { keys: vec![jwk] }, None);
        let internal: crate::auth::Secret = Arc::<str>::from("topsecret");
        let dual = crate::auth::DualAuth {
            internal,
            clerk: Arc::new(clerk),
        };

        let app = Router::new()
            .route("/ping", get(|| async { "ok" }))
            .layer(from_fn_with_state(
                dual,
                crate::auth::require_internal_or_clerk,
            ));

        // Valid shared secret -> 200.
        let resp = app
            .clone()
            .oneshot(
                Request::builder()
                    .uri("/ping")
                    .header("authorization", "Bearer topsecret")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::OK);

        // Valid Clerk JWT -> 200.
        let token = mint(
            &key,
            "k1",
            ClaimSpec { sub: "user_1", azp: None, exp: now_plus(3600), aud: None },
        );
        let resp = app
            .clone()
            .oneshot(
                Request::builder()
                    .uri("/ping")
                    .header("authorization", format!("Bearer {token}"))
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::OK);

        // Garbage token (neither secret nor valid JWT) -> 401.
        let resp = app
            .oneshot(
                Request::builder()
                    .uri("/ping")
                    .header("authorization", "Bearer nope")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::UNAUTHORIZED);
    }
}
