package finnhub

import (
	"encoding/json"
	"sync"
	"time"

	"github.com/gorilla/websocket"
)

// clientCmd is the control message the frontend sends over /ws to manage its
// symbol subscriptions.
type clientCmd struct {
	Action string `json:"action"` // "subscribe" | "unsubscribe"
	Symbol string `json:"symbol"`
}

// Client is one browser/frontend WebSocket connection. It owns its symbol set
// and a buffered outbound channel that the Hub pushes clean trade payloads onto.
type Client struct {
	hub  *Hub
	conn *websocket.Conn
	send chan []byte

	mu      sync.Mutex
	symbols map[string]bool
}

// NewClient wraps an upgraded WebSocket connection and links it to the Hub.
func NewClient(hub *Hub, conn *websocket.Conn) *Client {
	return &Client{
		hub:     hub,
		conn:    conn,
		send:    make(chan []byte, 64),
		symbols: map[string]bool{},
	}
}

func (c *Client) wants(sym string) bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.symbols[sym]
}

func (c *Client) addSymbol(sym string) bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.symbols[sym] {
		return false
	}
	c.symbols[sym] = true
	return true
}

func (c *Client) delSymbol(sym string) bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	if !c.symbols[sym] {
		return false
	}
	delete(c.symbols, sym)
	return true
}

func (c *Client) symbolsSnapshot() []string {
	c.mu.Lock()
	defer c.mu.Unlock()
	out := make([]string, 0, len(c.symbols))
	for s := range c.symbols {
		out = append(out, s)
	}
	return out
}

// ReadPump handles inbound control messages and drives subscription refcounts.
// It exits (and unregisters the client) on any read error or disconnect.
func (c *Client) ReadPump() {
	defer c.hub.remove(c)
	defer c.conn.Close()

	c.conn.SetReadLimit(4096)
	_ = c.conn.SetReadDeadline(time.Now().Add(90 * time.Second))
	c.conn.SetPongHandler(func(string) error {
		return c.conn.SetReadDeadline(time.Now().Add(90 * time.Second))
	})

	for {
		_, payload, err := c.conn.ReadMessage()
		if err != nil {
			return
		}
		var cmd clientCmd
		if err := json.Unmarshal(payload, &cmd); err != nil {
			continue
		}
		switch cmd.Action {
		case "subscribe":
			c.hub.subscribe(c, cmd.Symbol)
		case "unsubscribe":
			c.hub.unsubscribe(c, cmd.Symbol)
		}
	}
}

// WritePump flushes trade payloads to the frontend and emits periodic pings to
// defeat idle timeouts on Cloud Run's front-end load balancer.
func (c *Client) WritePump() {
	ticker := time.NewTicker(25 * time.Second)
	defer ticker.Stop()
	defer c.conn.Close()

	for {
		select {
		case msg, ok := <-c.send:
			_ = c.conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
			if !ok {
				_ = c.conn.WriteMessage(websocket.CloseMessage, []byte{})
				return
			}
			if err := c.conn.WriteMessage(websocket.TextMessage, msg); err != nil {
				return
			}
		case <-ticker.C:
			_ = c.conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
			if err := c.conn.WriteMessage(websocket.PingMessage, nil); err != nil {
				return
			}
		}
	}
}
