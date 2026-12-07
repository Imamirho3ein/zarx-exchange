package httpapi

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/gorilla/websocket"

	"zarx-exchange/api-gateway/internal/engine"
)

const (
	wsWriteWait    = 10 * time.Second
	wsPongWait     = 60 * time.Second
	wsPingPeriod   = 25 * time.Second
	wsMaxMessage   = 1024
	wsSendBuffer   = 16
	wsTickInterval = time.Second
	wsFetchTimeout = 3 * time.Second
)

type Hub struct {
	engine         *engine.Client
	allowedOrigins []string
	logger         *slog.Logger
	upgrader       websocket.Upgrader
	register       chan *wsClient
	unregister     chan *wsClient
	clients        map[*wsClient]struct{}
}

type wsClient struct {
	conn   *websocket.Conn
	symbol string
	send   chan []byte
}

type marketSnapshot struct {
	Type       string          `json:"type"`
	Symbol     string          `json:"symbol"`
	OrderBook  json.RawMessage `json:"orderbook"`
	Trades     json.RawMessage `json:"trades"`
	Markets    json.RawMessage `json:"markets"`
	ServerTime time.Time       `json:"server_time"`
}

func NewHub(engineClient *engine.Client, allowedOrigins []string, logger *slog.Logger) *Hub {
	hub := &Hub{
		engine:         engineClient,
		allowedOrigins: allowedOrigins,
		logger:         logger,
		register:       make(chan *wsClient, 32),
		unregister:     make(chan *wsClient, 32),
		clients:        make(map[*wsClient]struct{}),
	}

	hub.upgrader = websocket.Upgrader{
		ReadBufferSize:   4096,
		WriteBufferSize:  4096,
		HandshakeTimeout: 5 * time.Second,
		CheckOrigin:      hub.checkOrigin,
	}

	return hub
}

func (h *Hub) Handle(w http.ResponseWriter, r *http.Request) {
	symbol := strings.ToUpper(strings.TrimSpace(r.URL.Query().Get("symbol")))
	if symbol == "" || len(symbol) > symbolMaxLength || !symbolPattern.MatchString(symbol) {
		writeWSBadRequest(w, "VALIDATION_ERROR", "Invalid market symbol")
		return
	}

	conn, err := h.upgrader.Upgrade(w, r, nil)
	if err != nil {
		h.logger.Debug("websocket upgrade failed", "error", err)
		return
	}

	client := &wsClient{
		conn:   conn,
		symbol: symbol,
		send:   make(chan []byte, wsSendBuffer),
	}

	select {
	case h.register <- client:
	case <-time.After(2 * time.Second):
		_ = conn.Close()
		return
	}

	go client.writePump(h)
	go client.readPump(h)
}

func (h *Hub) Run(ctx context.Context) {
	ticker := time.NewTicker(wsTickInterval)
	defer ticker.Stop()

	defer func() {
		for client := range h.clients {
			close(client.send)
			_ = client.conn.Close()
		}
	}()

	for {
		select {
		case <-ctx.Done():
			return

		case client := <-h.register:
			h.clients[client] = struct{}{}

		case client := <-h.unregister:
			if _, exists := h.clients[client]; exists {
				delete(h.clients, client)
				close(client.send)
			}

		case <-ticker.C:
			h.broadcast(ctx)
		}
	}
}

func (h *Hub) broadcast(ctx context.Context) {
	if len(h.clients) == 0 {
		return
	}

	symbols := make(map[string]struct{})
	for client := range h.clients {
		symbols[client.symbol] = struct{}{}
	}

	fetchCtx, cancel := context.WithTimeout(ctx, wsFetchTimeout)
	defer cancel()

	markets, err := h.engine.RawGet(fetchCtx, "/api/v1/markets")
	if err != nil {
		h.logger.Debug("websocket snapshot failed", "resource", "markets", "error", err)
		return
	}

	for symbol := range symbols {
		orderBook, err := h.engine.RawGet(fetchCtx, "/api/v1/orderbook/"+symbol+"?depth=15")
		if err != nil {
			h.logger.Debug("websocket snapshot failed", "resource", "orderbook", "symbol", symbol, "error", err)
			continue
		}

		trades, err := h.engine.RawGet(fetchCtx, "/api/v1/trades/"+symbol+"?limit=30")
		if err != nil {
			h.logger.Debug("websocket snapshot failed", "resource", "trades", "symbol", symbol, "error", err)
			continue
		}

		payload, err := json.Marshal(marketSnapshot{
			Type:       "snapshot",
			Symbol:     symbol,
			OrderBook:  orderBook,
			Trades:     trades,
			Markets:    markets,
			ServerTime: time.Now().UTC(),
		})
		if err != nil {
			h.logger.Warn("websocket snapshot marshal failed", "error", err)
			continue
		}

		for client := range h.clients {
			if client.symbol != symbol {
				continue
			}
			select {
			case client.send <- payload:
			default:
				// Slow consumer: drop it instead of impacting other clients.
				select {
				case h.unregister <- client:
				default:
				}
			}
		}
	}
}

func (h *Hub) checkOrigin(r *http.Request) bool {
	origin := strings.TrimRight(strings.TrimSpace(r.Header.Get("Origin")), "/")
	if origin == "" {
		// Non-browser MCP/CLI clients do not send Origin.
		return true
	}
	for _, allowed := range h.allowedOrigins {
		if origin == strings.TrimRight(allowed, "/") {
			return true
		}
	}
	return false
}

func (c *wsClient) readPump(h *Hub) {
	defer func() {
		select {
		case h.unregister <- c:
		default:
		}
		_ = c.conn.Close()
	}()

	c.conn.SetReadLimit(wsMaxMessage)
	_ = c.conn.SetReadDeadline(time.Now().Add(wsPongWait))
	c.conn.SetPongHandler(func(string) error {
		return c.conn.SetReadDeadline(time.Now().Add(wsPongWait))
	})

	for {
		if _, _, err := c.conn.ReadMessage(); err != nil {
			return
		}
	}
}

func (c *wsClient) writePump(h *Hub) {
	ticker := time.NewTicker(wsPingPeriod)
	defer func() {
		ticker.Stop()
		_ = c.conn.Close()
	}()

	for {
		select {
		case message, ok := <-c.send:
			_ = c.conn.SetWriteDeadline(time.Now().Add(wsWriteWait))
			if !ok {
				_ = c.conn.WriteMessage(websocket.CloseMessage, []byte{})
				return
			}
			if err := c.conn.WriteMessage(websocket.TextMessage, message); err != nil {
				return
			}

		case <-ticker.C:
			_ = c.conn.SetWriteDeadline(time.Now().Add(wsWriteWait))
			if err := c.conn.WriteMessage(websocket.PingMessage, nil); err != nil {
				return
			}
		}
	}
}

func writeWSBadRequest(w http.ResponseWriter, code, message string) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(http.StatusBadRequest)
	_ = json.NewEncoder(w).Encode(map[string]any{
		"error": map[string]string{
			"code":    code,
			"message": message,
		},
	})
}
