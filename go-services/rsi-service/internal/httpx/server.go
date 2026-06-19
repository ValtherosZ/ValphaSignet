package httpx

import (
	"context"
	"log"
	"net/http"
	"os"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"

	"github.com/valtherosz-ui/rsi-service/internal/config"
	"github.com/valtherosz-ui/rsi-service/internal/market"
	"github.com/valtherosz-ui/rsi-service/internal/store"
)

// App wires together the store, market provider, and HTTP router.
type App struct {
	Cfg      config.Config
	Store    *store.Store
	Provider market.Provider
	JWKS     *jwksCache
	logger   *log.Logger
	srv      *http.Server
}

// NewApp opens the DB pool and builds dependencies.
func NewApp(ctx context.Context, cfg config.Config) (*App, error) {
	st, err := store.New(ctx, cfg.DatabaseURL)
	if err != nil {
		return nil, err
	}
	// Yahoo first (free); fall back to Finnhub (key required) when Yahoo blocks
	// the server's datacenter IP, which is common from Cloud Run / Fly.io.
	providers := []market.Provider{market.NewYahooProvider()}
	if cfg.FinnhubAPIKey != "" {
		providers = append(providers, market.NewFinnhub(cfg.FinnhubAPIKey))
	}
	return &App{
		Cfg:      cfg,
		Store:    st,
		Provider: market.NewFallback(providers...),
		JWKS:     newJWKS(cfg.ClerkJWKSURL, cfg.ClerkIssuer),
		logger:   log.New(os.Stdout, "[rsi-service] ", log.LstdFlags),
	}, nil
}

// Router builds the HTTP handler with CORS, logging, and auth.
func (a *App) Router() http.Handler {
	r := chi.NewRouter()
	r.Use(middleware.RequestID)
	r.Use(middleware.RealIP)
	r.Use(middleware.Recoverer)
	r.Use(middleware.Timeout(30 * time.Second))

	// CORS: the frontend is cross-origin (Vercel) calling this Go service.
	r.Use(cors.Handler(cors.Options{
		AllowedOrigins:   a.Cfg.CORSOrigins,
		AllowedMethods:   []string{http.MethodGet, http.MethodOptions},
		AllowedHeaders:   []string{"Authorization", "Content-Type"},
		AllowCredentials: false,
		MaxAge:           300,
	}))

	r.Get("/healthz", a.healthz)

	// /api/rsi is public: RSI is public market data and the endpoint returns an
	// HTML fragment consumed by HTMX (no client-side auth token available).
	r.Get("/api/rsi", a.GetRSI)

	return r
}

// Start begins serving HTTP on the configured port (blocking).
func (a *App) Start() error {
	a.srv = &http.Server{
		Addr:              ":" + a.Cfg.Port,
		Handler:           a.Router(),
		ReadHeaderTimeout: 5 * time.Second,
	}
	return a.srv.ListenAndServe()
}

// Shutdown gracefully stops the HTTP server.
func (a *App) Shutdown(ctx context.Context) error {
	if a.srv == nil {
		return nil
	}
	return a.srv.Shutdown(ctx)
}

func (a *App) logf(format string, args ...any) {
	a.logger.Printf(format, args...)
}
