package config

import (
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"
)

// Config holds all runtime configuration for the RSI service, sourced from env.
type Config struct {
	Port          string
	Env           string
	DatabaseURL   string
	ClerkJWKSURL  string
	ClerkIssuer   string
	FinnhubAPIKey string
	CacheTTL      time.Duration
	CORSOrigins   []string
}

// Load reads configuration from the environment and validates required keys.
func Load() (Config, error) {
	cfg := Config{
		Port:          envStr("PORT", "8787"),
		Env:           envStr("APP_ENV", "development"),
		DatabaseURL:   os.Getenv("DATABASE_URL"),
		ClerkJWKSURL:  os.Getenv("CLERK_JWKS_URL"),
		ClerkIssuer:   os.Getenv("CLERK_ISSUER"),
		FinnhubAPIKey: os.Getenv("FINNHUB_API_KEY"),
		CacheTTL:      envDuration("RSI_CACHE_TTL", 15*time.Minute),
		CORSOrigins:   envList("CORS_ORIGIN", []string{"*"}),
	}

	var missing []string
	if cfg.DatabaseURL == "" {
		missing = append(missing, "DATABASE_URL")
	}
	if cfg.ClerkJWKSURL == "" {
		missing = append(missing, "CLERK_JWKS_URL")
	}
	if cfg.FinnhubAPIKey == "" {
		missing = append(missing, "FINNHUB_API_KEY")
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
		if n, err := strconv.Atoi(v); err == nil {
			return time.Duration(n) * time.Second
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
