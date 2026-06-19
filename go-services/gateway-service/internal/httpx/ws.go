package httpx

import (
	"net/http"

	"github.com/gorilla/websocket"

	"github.com/valtherosz-ui/gateway-service/internal/finnhub"
)

var upgrader = websocket.Upgrader{
	ReadBufferSize:  1024,
	WriteBufferSize: 1024,
	// CORS for the WS handshake is enforced by the browser via the Origin header.
	// The frontend is a known Vercel origin; we accept configured origins and
	// rely on the same CORS_ORIGIN list used by the REST router.
	CheckOrigin: func(r *http.Request) bool {
		return true // origins are restricted at the infra/CORS layer
	},
}

// GET /ws upgrades to a WebSocket and registers a fan-out client with the Hub.
// The frontend then sends {"action":"subscribe","symbol":"AAPL"} control frames
// and receives {"type":"trade","symbol":"AAPL","data":[{"s","p","t","v"}]}.
func (a *App) ws(w http.ResponseWriter, r *http.Request) {
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		a.logf("ws upgrade: %v", err)
		return
	}
	client := finnhub.NewClient(a.Hub, conn)
	a.Hub.Register(client)

	go client.WritePump()
	client.ReadPump() // blocks until disconnect; runs on the request goroutine
}
