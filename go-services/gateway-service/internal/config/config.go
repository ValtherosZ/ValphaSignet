package config

import (
	"fmt"
	"os"
	"strings"
	"time"
)

// Config holds all runtime configuration for the gateway service, sourced from env.
type Config struct {
	Port          string
	Env           string
	FinnhubAPIKey string
	FinnhubBase   string
	FinnhubWS     string
	DatabaseURL   string
	ClerkJWKSURL  string
	ClerkIssuer   string
	CacheTTL      time.Duration
	CORSOrigins   []string
}

// Load reads configuration from the environment and validates required keys.
func Load() (Config, error) {
	cfg := Config{
		Port:          envStr("PORT", "8788"),
		Env:           envStr("APP_ENV", "development"),
		FinnhubAPIKey: os.Getenv("FINNHUB_API_KEY"),
		FinnhubBase:   envStr("FINNHUB_BASE", "https://finnhub.io/api/v1"),
		FinnhubWS:     envStr("FINNHUB_WS", "wss://ws.finnhub.io"),
		DatabaseURL:   os.Getenv("DATABASE_URL"),
		ClerkJWKSURL:  os.Getenv("CLERK_JWKS_URL"),
		ClerkIssuer:   os.Getenv("CLERK_ISSUER"),
		CacheTTL:      envDuration("CACHE_TTL", 15*time.Second),
		CORSOrigins:   envList("CORS_ORIGIN", []string{"*"}),
	}

	var missing []string
	if cfg.FinnhubAPIKey == "" {
		missing = append(missing, "FINNHUB_API_KEY")
	}
	if cfg.DatabaseURL == "" {
		missing = append(missing, "DATABASE_URL")
	}
	if len(missing) > 0 {
		return cfg, fmt.Errorf("missing required env vars: %s", strings.Join(missing, ", "))
	}
	return cfg, nil
}

func envStr(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}

func envDuration(key string, def time.Duration) time.Duration {
	if v := os.Getenv(key); v != "" {
		if d, err := time.ParseDuration(v); err == nil {
			return d
		}
	}
	return def
}

func envList(key string, def []string) []string {
	v := os.Getenv(key)
	if v == "" {
		return def
	}
	parts := strings.Split(v, ",")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		if t := strings.TrimSpace(p); t != "" {
			out = append(out, t)
		}
	}
	if len(out) == 0 {
		return def
	}
	return out
}
