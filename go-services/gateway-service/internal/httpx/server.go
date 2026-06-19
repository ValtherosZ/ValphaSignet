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

	"github.com/valtherosz-ui/gateway-service/internal/config"
	"github.com/valtherosz-ui/gateway-service/internal/finnhub"
	"github.com/valtherosz-ui/gateway-service/internal/store"
)

// App wires the Finnhub client, portfolio store, WS hub, and HTTP router.
type App struct {
	Cfg    config.Config
	FH     *finnhub.RESTClient
	Store  *store.Store
	Hub    *finnhub.Hub
	JWKS   *jwksCache
	logger *log.Logger
	srv    *http.Server
}

// NewApp opens the DB pool and builds all dependencies.
func NewApp(ctx context.Context, cfg config.Config) (*App, error) {
	st, err := store.New(ctx, cfg.DatabaseURL)
	if err != nil {
		return nil, err
	}
	return &App{
		Cfg:    cfg,
		FH:     finnhub.NewRESTClient(cfg.FinnhubAPIKey, cfg.FinnhubBase, cfg.CacheTTL),
		Store:  st,
		Hub:    finnhub.NewHub(cfg.FinnhubAPIKey, cfg.FinnhubWS),
		JWKS:   newJWKS(cfg.ClerkJWKSURL, cfg.ClerkIssuer),
		logger: log.New(os.Stdout, "[gateway] ", log.LstdFlags),
	}, nil
}

// Router builds the HTTP handler with CORS, logging, and auth.
func (a *App) Router() http.Handler {
	r := chi.NewRouter()
	r.Use(middleware.RequestID)
	r.Use(middleware.RealIP)
	r.Use(middleware.Recoverer)
	r.Use(middleware.Timeout(30 * time.Second))

	// The frontend (Vercel) is cross-origin to this Go service.
	r.Use(cors.Handler(cors.Options{
		AllowedOrigins:   a.Cfg.CORSOrigins,
		AllowedMethods:   []string{http.MethodGet, http.MethodOptions},
		AllowedHeaders:   []string{"Authorization", "Content-Type"},
		AllowCredentials: false,
		MaxAge:           300,
	}))

	r.Get("/healthz", a.healthz)

	// Public market-data REST proxy (Finnhub key never reaches the client).
	r.Get("/api/quote", a.getQuote)
	r.Get("/api/candle", a.getCandle)
	r.Get("/api/metric", a.getMetric)
	r.Get("/api/news", a.getNews)

	// User-scoped portfolio stats (HTMX) — Clerk JWT required.
	if a.JWKS.url != "" {
		r.Group(func(r chi.Router) {
			r.Use(a.JWKS.RequireAuth)
			r.Get("/api/portfolio-stats", a.getPortfolioStats)
		})
	}

	// Real-time trade stream (WebSocket fan-out proxy).
	r.Get("/ws", a.ws)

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
