package httpx

import (
	"context"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"math/big"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/golang-jwt/jwt/v5"

	"github.com/valtherosz-ui/rsi-service/internal/domain"
)

type contextKey string

const userIDKey contextKey = "userID"

// userIDFromContext extracts the authenticated Clerk user id set by AuthMiddleware.
func userIDFromContext(ctx context.Context) (string, bool) {
	v, ok := ctx.Value(userIDKey).(string)
	return v, ok
}

// jwksCache fetches and caches Clerk signing keys (RS256).
type jwksCache struct {
	url       string
	issuer    string // optional; if set, the JWT `iss` claim must match
	client    *http.Client
	mu        sync.RWMutex
	keys      map[string]*rsa.PublicKey
	refreshAt time.Time
}

func newJWKS(url, issuer string) *jwksCache {
	return &jwksCache{
		url:    url,
		issuer: issuer,
		client: &http.Client{Timeout: 10 * time.Second},
	}
}

type rawJWK struct {
	Kty string `json:"kty"`
	Kid string `json:"kid"`
	Use string `json:"use"`
	N   string `json:"n"`
	E   string `json:"e"`
}

type rawJWKS struct {
	Keys []rawJWK `json:"keys"`
}

// keyFunc implements jwt.Keyfunc with lazy, hourly-refreshing JWKS.
func (j *jwksCache) keyFunc(token *jwt.Token) (interface{}, error) {
	if _, ok := token.Method.(*jwt.SigningMethodRSA); !ok {
		return nil, fmt.Errorf("unexpected signing method: %v", token.Header["alg"])
	}
	kid, _ := token.Header["kid"].(string)

	j.mu.RLock()
	key, ok := j.keys[kid]
	fresh := ok && time.Now().Before(j.refreshAt)
	j.mu.RUnlock()
	if !fresh {
		if err := j.refresh(); err != nil {
			// Fall back to existing keys if we have them.
			j.mu.RLock()
			key, ok = j.keys[kid]
			j.mu.RUnlock()
			if !ok {
				return nil, fmt.Errorf("jwks refresh failed: %w", err)
			}
		} else {
			j.mu.RLock()
			key, ok = j.keys[kid]
			j.mu.RUnlock()
		}
	}
	if key == nil {
		return nil, fmt.Errorf("no key for kid %q", kid)
	}
	return key, nil
}

func (j *jwksCache) refresh() error {
	req, err := http.NewRequest(http.MethodGet, j.url, nil)
	if err != nil {
		return err
	}
	resp, err := j.client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("jwks endpoint returned %d", resp.StatusCode)
	}
	var set rawJWKS
	if err := json.NewDecoder(resp.Body).Decode(&set); err != nil {
		return err
	}

	parsed := make(map[string]*rsa.PublicKey, len(set.Keys))
	for _, k := range set.Keys {
		if k.Kty != "RSA" || k.N == "" || k.E == "" {
			continue
		}
		pub, err := rsaPublicKey(k.N, k.E)
		if err != nil {
			continue
		}
		parsed[k.Kid] = pub
	}
	if len(parsed) == 0 {
		return fmt.Errorf("jwks contained no usable RSA keys")
	}

	j.mu.Lock()
	j.keys = parsed
	j.refreshAt = time.Now().Add(1 * time.Hour)
	j.mu.Unlock()
	return nil
}

// AuthMiddleware verifies a Clerk session Bearer JWT and stores the user id (sub) in context.
func (j *jwksCache) AuthMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		header := r.Header.Get("Authorization")
		if !strings.HasPrefix(header, "Bearer ") {
			writeJSON(w, http.StatusUnauthorized, domain.ErrorResponse{Error: "missing bearer token"})
			return
		}
		tokenStr := strings.TrimSpace(strings.TrimPrefix(header, "Bearer "))

		claims := jwt.RegisteredClaims{}
		parser := jwt.NewParser(jwt.WithValidMethods([]string{"RS256"}))
		_, err := parser.ParseWithClaims(tokenStr, &claims, j.keyFunc)
		if err != nil {
			writeJSON(w, http.StatusUnauthorized, domain.ErrorResponse{Error: "invalid token"})
			return
		}
		if j.issuer != "" && claims.Issuer != j.issuer {
			writeJSON(w, http.StatusUnauthorized, domain.ErrorResponse{Error: "invalid issuer"})
			return
		}
		if claims.Subject == "" {
			writeJSON(w, http.StatusUnauthorized, domain.ErrorResponse{Error: "missing subject"})
			return
		}

		ctx := context.WithValue(r.Context(), userIDKey, claims.Subject)
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

// rsaPublicKey reconstructs an RSA public key from JWK base64url modulus/exponent.
func rsaPublicKey(n, e string) (*rsa.PublicKey, error) {
	nBytes, err := base64.RawURLEncoding.DecodeString(n)
	if err != nil {
		return nil, err
	}
	eBytes, err := base64.RawURLEncoding.DecodeString(e)
	if err != nil {
		return nil, err
	}
	exponent := 0
	for _, b := range eBytes {
		exponent = (exponent << 8) | int(b&0xff)
	}
	mod := new(big.Int).SetBytes(nBytes)
	if exponent < 1 {
		return nil, fmt.Errorf("invalid exponent")
	}
	return &rsa.PublicKey{N: mod, E: exponent}, nil
}
