package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/valtherosz-ui/rsi-service/internal/config"
	"github.com/valtherosz-ui/rsi-service/internal/httpx"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		log.Fatalf("config: %v", err)
	}

	stop, stopCancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stopCancel()

	app, err := httpx.NewApp(context.Background(), cfg)
	if err != nil {
		log.Fatalf("init: %v", err)
	}
	defer app.Store.Close()

	go func() {
		log.Printf("rsi-service listening on :%s (env=%s)", cfg.Port, cfg.Env)
		if err := app.Start(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("server: %v", err)
		}
	}()

	<-stop.Done()
	log.Println("shutdown signal received, draining...")
	shutCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := app.Shutdown(shutCtx); err != nil {
		log.Printf("shutdown: %v", err)
	}
	log.Println("bye")
}
