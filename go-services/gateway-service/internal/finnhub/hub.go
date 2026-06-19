package finnhub

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"os"
	"sync"
	"time"

	"github.com/gorilla/websocket"

	"github.com/valtherosz-ui/gateway-service/internal/domain"
)

// finnhubSub is the control frame format Finnhub's WS API expects.
type finnhubSub struct {
	Type   string `json:"type"`   // "subscribe" | "unsubscribe"
	Symbol string `json:"symbol"`
}

// finnhubTradeFrame is the trade message Finnhub pushes down the WS.
type finnhubTradeFrame struct {
	Type string         `json:"type"` // "trade" | "ping" | ...
	Data []domain.Trade `json:"data"`
}

// Hub owns the single upstream Finnhub WebSocket connection and fans clean
// trade payloads out to subscribed frontend clients. One upstream connection
// per gateway instance keeps Finnhub connection limits low and lets many
// browser tabs share it via refcounted symbol subscriptions.
type Hub struct {
	apiKey string
	wsURL  string
	dialer *websocket.Dialer

	mu       sync.RWMutex
	clients  map[*Client]struct{}
	subs     map[string]int // symbol -> active subscriber count

	writeMu  sync.Mutex // serializes writes to the upstream socket
	upstream *websocket.Conn
	upOK     bool

	log *log.Logger
}

func NewHub(apiKey, wsURL string) *Hub {
	return &Hub{
		apiKey:  apiKey,
		wsURL:   wsURL,
		dialer:  &websocket.Dialer{HandshakeTimeout: 10 * time.Second},
		clients: map[*Client]struct{}{},
		subs:    map[string]int{},
		log:     log.New(os.Stdout, "[ws-hub] ", log.LstdFlags),
	}
}

// Run owns the upstream connection lifecycle (connect, read, reconnect) and
// must be started in its own goroutine. It exits when ctx is canceled.
func (h *Hub) Run(ctx context.Context) {
	backoff := time.Second
	for {
		if ctx.Err() != nil {
			return
		}
		conn, err := h.dial(ctx)
		if err != nil {
			h.log.Printf("upstream dial failed: %v (retry in %s)", err, backoff)
			select {
			case <-time.After(backoff):
			case <-ctx.Done():
				return
			}
			if backoff < 30*time.Second {
				backoff *= 2
			}
			continue
		}
		backoff = time.Second
		h.log.Printf("upstream connected")

		// Install the new connection and replay active subscriptions.
		h.mu.Lock()
		h.upstream = conn
		h.upOK = true
		h.writeMu.Lock()
		for sym := range h.subs {
			_ = writeRaw(conn, finnhubSub{Type: "subscribe", Symbol: sym})
		}
		h.writeMu.Unlock()
		h.mu.Unlock()

		h.readPump(conn)

		h.mu.Lock()
		h.upOK = false
		h.upstream = nil
		h.mu.Unlock()
		_ = conn.Close()
		h.log.Printf("upstream disconnected; reconnecting")
	}
}

func (h *Hub) dial(ctx context.Context) (*websocket.Conn, error) {
	url := fmt.Sprintf("%s?token=%s", h.wsURL, h.apiKey)
	conn, _, err := h.dialer.DialContext(ctx, url, nil)
	return conn, err
}

func writeRaw(conn *websocket.Conn, msg any) error {
	b, err := json.Marshal(msg)
	if err != nil {
		return err
	}
	return conn.WriteMessage(websocket.TextMessage, b)
}

// readPump drains upstream frames and dispatches trade messages.
func (h *Hub) readPump(conn *websocket.Conn) {
	for {
		_, payload, err := conn.ReadMessage()
		if err != nil {
			h.log.Printf("upstream read ended: %v", err)
			return
		}
		var frame finnhubTradeFrame
		if err := json.Unmarshal(payload, &frame); err != nil {
			continue // non-JSON keepalive / crumb — ignore
		}
		if frame.Type != "trade" || len(frame.Data) == 0 {
			continue
		}
		h.broadcast(frame.Data)
	}
}

// broadcast routes clean trade payloads to every client subscribed to the symbol.
func (h *Hub) broadcast(trades []domain.Trade) {
	bySym := make(map[string][]domain.Trade, 4)
	for _, t := range trades {
		bySym[t.Symbol] = append(bySym[t.Symbol], t)
	}
	h.mu.RLock()
	defer h.mu.RUnlock()
	for sym, ts := range bySym {
		msg, _ := json.Marshal(map[string]any{"type": "trade", "symbol": sym, "data": ts})
		for c := range h.clients {
			if !c.wants(sym) {
				continue
			}
			select {
			case c.send <- msg:
			default: // slow client: drop rather than block the hub
			}
		}
	}
}

// --- client lifecycle (called from client goroutines) ---

// Register adds a client to the fan-out set.
func (h *Hub) Register(c *Client) {
	h.mu.Lock()
	h.clients[c] = struct{}{}
	h.mu.Unlock()
}

func (h *Hub) remove(c *Client) {
	h.mu.Lock()
	if _, ok := h.clients[c]; ok {
		delete(h.clients, c)
		for sym := range c.symbolsSnapshot() {
			h.decLocked(sym)
		}
	}
	h.mu.Unlock()
	close(c.send)
}

// subscribe adds sym for this client and subscribes upstream on the first subscriber.
func (h *Hub) subscribe(c *Client, sym string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if !c.addSymbol(sym) {
		return
	}
	h.subs[sym]++
	if h.subs[sym] == 1 {
		h.sendUpstream(finnhubSub{Type: "subscribe", Symbol: sym})
	}
}

// unsubscribe removes sym for this client and unsubscribes upstream on the last subscriber.
func (h *Hub) unsubscribe(c *Client, sym string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if !c.delSymbol(sym) {
		return
	}
	h.decLocked(sym)
}

// decLocked decrements a symbol refcount and unsubscribes upstream at zero.
// Caller must hold h.mu.
func (h *Hub) decLocked(sym string) {
	h.subs[sym]--
	if h.subs[sym] <= 0 {
		delete(h.subs, sym)
		h.sendUpstream(finnhubSub{Type: "unsubscribe", Symbol: sym})
	}
}

// sendUpstream writes a control frame to the upstream socket. Caller must hold h.mu.
func (h *Hub) sendUpstream(msg finnhubSub) {
	if !h.upOK || h.upstream == nil {
		return // active set is replayed by Run() on the next successful connect
	}
	h.writeMu.Lock()
	defer h.writeMu.Unlock()
	_ = writeRaw(h.upstream, msg)
}
