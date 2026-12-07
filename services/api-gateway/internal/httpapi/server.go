package httpapi

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/mail"
	"regexp"
	"runtime/debug"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"golang.org/x/time/rate"

	"zarx-exchange/api-gateway/internal/auth"
	"zarx-exchange/api-gateway/internal/config"
	"zarx-exchange/api-gateway/internal/engine"
	"zarx-exchange/api-gateway/internal/store"
)

const (
	sessionCookie   = "zarx_session"
	maxAuthBody     = 16 << 10
	maxOrderBody    = 64 << 10
	requestTimeout  = 8 * time.Second
	symbolMaxLength = 32
)

var symbolPattern = regexp.MustCompile(`^[A-Z0-9]{2,12}-[A-Z0-9]{2,12}$`)

type Server struct {
	cfg          config.Config
	users        *store.Store
	tokens       *auth.Manager
	engine       *engine.Client
	hub          *Hub
	logger       *slog.Logger
	generalLimit *ipLimiter
	authLimit    *ipLimiter
	argonSlots   chan struct{}
	dummyHash    string
}

func NewServer(
	cfg config.Config,
	users *store.Store,
	tokens *auth.Manager,
	engineClient *engine.Client,
	logger *slog.Logger,
) (*Server, error) {
	dummyHash, err := auth.HashPassword("zarx-timing-equalization-dummy-password")
	if err != nil {
		return nil, err
	}

	return &Server{
		cfg:          cfg,
		users:        users,
		tokens:       tokens,
		engine:       engineClient,
		hub:          NewHub(engineClient, cfg.AllowedOrigins, logger),
		logger:       logger,
		generalLimit: newIPLimiter(rate.Every(50*time.Millisecond), 60),
		authLimit:    newIPLimiter(rate.Every(12*time.Second), 5),
		argonSlots:   make(chan struct{}, 4),
		dummyHash:    dummyHash,
	}, nil
}

func (s *Server) RunHub(ctx context.Context) {
	s.hub.Run(ctx)
}

func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /health", s.handleHealth)
	mux.HandleFunc("POST /api/v1/auth/register", s.authRateLimit(s.handleRegister))
	mux.HandleFunc("POST /api/v1/auth/login", s.authRateLimit(s.handleLogin))
	mux.HandleFunc("POST /api/v1/auth/logout", s.handleLogout)
	mux.HandleFunc("GET /api/v1/auth/me", s.requireAuth(s.handleMe))

	mux.HandleFunc("GET /api/v1/markets", s.handleMarkets)
	mux.HandleFunc("GET /api/v1/orderbook/{symbol}", s.handleOrderbook)
	mux.HandleFunc("GET /api/v1/trades/{symbol}", s.handleTrades)

	mux.HandleFunc("GET /api/v1/orders", s.requireAuth(s.handleOpenOrders))
	mux.HandleFunc("POST /api/v1/orders", s.requireAuth(s.handlePlaceOrder))
	mux.HandleFunc("DELETE /api/v1/orders/{order_id}", s.requireAuth(s.handleCancelOrder))
	mux.HandleFunc("GET /api/v1/account", s.requireAuth(s.handleAccount))

	mux.HandleFunc("GET /ws", s.hub.Handle)
	mux.HandleFunc("/", s.handleNotFound)

	handler := s.recoverer(mux)
	handler = s.originGuard(handler)
	handler = s.generalRateLimit(handler)
	handler = s.accessLog(handler)
	handler = s.securityHeaders(handler)
	handler = s.requestID(handler)

	return handler
}

// ── Health ────────────────────────────────────────────────────────────────

func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
	defer cancel()

	database := "ok"
	engineStatus := "ok"
	status := http.StatusOK
	overall := "ok"

	if err := s.users.Ping(ctx); err != nil {
		database = "down"
		status = http.StatusServiceUnavailable
		overall = "degraded"
	}
	if err := s.engine.Health(ctx); err != nil {
		engineStatus = "down"
		status = http.StatusServiceUnavailable
		overall = "degraded"
	}

	s.writeJSON(w, status, map[string]any{
		"status":    overall,
		"service":   "api-gateway",
		"version":   "0.1.0",
		"database":  database,
		"engine":    engineStatus,
		"timestamp": time.Now().UTC().Format(time.RFC3339),
	})
}

// ── Auth ──────────────────────────────────────────────────────────────────

type credentialsRequest struct {
	Email       string `json:"email"`
	Password    string `json:"password"`
	DisplayName string `json:"display_name"`
}

func (s *Server) handleRegister(w http.ResponseWriter, r *http.Request) {
	var request credentialsRequest
	if err := decodeJSON(w, r, maxAuthBody, &request); err != nil {
		s.badRequest(w)
		return
	}

	email, err := normalizeEmail(request.Email)
	if err != nil {
		s.writeError(w, http.StatusBadRequest, "VALIDATION_ERROR", "Enter a valid email address")
		return
	}
	if len(request.Password) < 12 || len(request.Password) > 128 {
		s.writeError(w, http.StatusBadRequest, "VALIDATION_ERROR", "Password must be between 12 and 128 characters")
		return
	}

	displayName, err := normalizeDisplayName(request.DisplayName, email)
	if err != nil {
		s.writeError(w, http.StatusBadRequest, "VALIDATION_ERROR", "Display name must be at most 64 characters")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
	defer cancel()

	var passwordHash string
	if err := s.runArgon(ctx, func() error {
		var hashErr error
		passwordHash, hashErr = auth.HashPassword(request.Password)
		return hashErr
	}); err != nil {
		s.logger.Error("password hashing unavailable", "error", err)
		s.writeError(w, http.StatusServiceUnavailable, "SERVICE_UNAVAILABLE", "Service temporarily unavailable")
		return
	}

	user, err := s.users.CreateUser(ctx, email, passwordHash, displayName)
	if err != nil {
		if errors.Is(err, store.ErrEmailTaken) {
			s.writeError(w, http.StatusConflict, "EMAIL_TAKEN", "Email is already registered")
			return
		}
		s.logger.Error("create user failed", "error", err)
		s.writeError(w, http.StatusInternalServerError, "INTERNAL", "Could not create account")
		return
	}

	token, err := s.tokens.Issue(user.ID, user.Email)
	if err != nil {
		s.logger.Error("issue token failed", "error", err)
		s.writeError(w, http.StatusInternalServerError, "INTERNAL", "Could not create session")
		return
	}

	s.setSessionCookie(w, token)
	s.audit(r, user.ID, "auth.register", map[string]any{"email": email})
	s.writeJSON(w, http.StatusCreated, map[string]any{"user": user})
}

func (s *Server) handleLogin(w http.ResponseWriter, r *http.Request) {
	var request credentialsRequest
	if err := decodeJSON(w, r, maxAuthBody, &request); err != nil {
		s.badRequest(w)
		return
	}

	email, err := normalizeEmail(request.Email)
	if err != nil || request.Password == "" || len(request.Password) > 128 {
		s.audit(r, "", "auth.login_failed", map[string]any{"reason": "invalid_input"})
		s.writeError(w, http.StatusUnauthorized, "INVALID_CREDENTIALS", "Invalid email or password")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
	defer cancel()

	user, passwordHash, lookupErr := s.users.GetUserByEmail(ctx, email)
	if lookupErr != nil {
		if errors.Is(lookupErr, store.ErrNotFound) {
			// Equalize timing so the endpoint does not reveal whether an email exists.
			_ = s.runArgon(ctx, func() error {
				_, _ = auth.VerifyPassword(s.dummyHash, request.Password)
				return nil
			})
			s.audit(r, "", "auth.login_failed", map[string]any{"reason": "unknown_email"})
			s.writeError(w, http.StatusUnauthorized, "INVALID_CREDENTIALS", "Invalid email or password")
			return
		}
		s.logger.Error("lookup user failed", "error", lookupErr)
		s.writeError(w, http.StatusInternalServerError, "INTERNAL", "Could not sign in")
		return
	}

	valid := false
	if err := s.runArgon(ctx, func() error {
		var verifyErr error
		valid, verifyErr = auth.VerifyPassword(passwordHash, request.Password)
		return verifyErr
	}); err != nil {
		s.logger.Error("password verification unavailable", "error", err)
		s.writeError(w, http.StatusServiceUnavailable, "SERVICE_UNAVAILABLE", "Service temporarily unavailable")
		return
	}

	if !valid {
		s.audit(r, user.ID, "auth.login_failed", map[string]any{"reason": "bad_password"})
		s.writeError(w, http.StatusUnauthorized, "INVALID_CREDENTIALS", "Invalid email or password")
		return
	}

	token, err := s.tokens.Issue(user.ID, user.Email)
	if err != nil {
		s.logger.Error("issue token failed", "error", err)
		s.writeError(w, http.StatusInternalServerError, "INTERNAL", "Could not create session")
		return
	}

	s.setSessionCookie(w, token)
	s.audit(r, user.ID, "auth.login", nil)
	s.writeJSON(w, http.StatusOK, map[string]any{"user": user})
}

func (s *Server) handleLogout(w http.ResponseWriter, r *http.Request) {
	s.clearSessionCookie(w)
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) handleMe(w http.ResponseWriter, r *http.Request) {
	user, ok := userFromContext(r.Context())
	if !ok {
		s.unauthorized(w)
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 4*time.Second)
	defer cancel()

	profile, err := s.users.GetUserByID(ctx, user.ID)
	if err != nil {
		if errors.Is(err, store.ErrNotFound) {
			s.clearSessionCookie(w)
			s.unauthorized(w)
			return
		}
		s.logger.Error("get profile failed", "error", err)
		s.writeError(w, http.StatusInternalServerError, "INTERNAL", "Could not load profile")
		return
	}

	s.writeJSON(w, http.StatusOK, map[string]any{"user": profile})
}

// ── Public market proxy ───────────────────────────────────────────────────

func (s *Server) handleMarkets(w http.ResponseWriter, r *http.Request) {
	s.proxy(w, r, http.MethodGet, "/api/v1/markets", "")
}

func (s *Server) handleOrderbook(w http.ResponseWriter, r *http.Request) {
	symbol := strings.ToUpper(strings.TrimSpace(r.PathValue("symbol")))
	if symbol == "" || len(symbol) > symbolMaxLength || !symbolPattern.MatchString(symbol) {
		s.writeError(w, http.StatusBadRequest, "VALIDATION_ERROR", "Invalid market symbol")
		return
	}

	path := "/api/v1/orderbook/" + symbol
	if r.URL.RawQuery != "" {
		path += "?" + r.URL.RawQuery
	}
	s.proxy(w, r, http.MethodGet, path, "")
}

func (s *Server) handleTrades(w http.ResponseWriter, r *http.Request) {
	symbol := strings.ToUpper(strings.TrimSpace(r.PathValue("symbol")))
	if symbol == "" || len(symbol) > symbolMaxLength || !symbolPattern.MatchString(symbol) {
		s.writeError(w, http.StatusBadRequest, "VALIDATION_ERROR", "Invalid market symbol")
		return
	}

	path := "/api/v1/trades/" + symbol
	if r.URL.RawQuery != "" {
		path += "?" + r.URL.RawQuery
	}
	s.proxy(w, r, http.MethodGet, path, "")
}

// ── Authenticated trading proxy ───────────────────────────────────────────

func (s *Server) handleOpenOrders(w http.ResponseWriter, r *http.Request) {
	user, ok := userFromContext(r.Context())
	if !ok {
		s.unauthorized(w)
		return
	}

	path := "/api/v1/orders"
	if r.URL.RawQuery != "" {
		path += "?" + r.URL.RawQuery
	}
	s.proxy(w, r, http.MethodGet, path, user.ID)
}

func (s *Server) handlePlaceOrder(w http.ResponseWriter, r *http.Request) {
	user, ok := userFromContext(r.Context())
	if !ok {
		s.unauthorized(w)
		return
	}
	s.proxy(w, r, http.MethodPost, "/api/v1/orders", user.ID)
}

func (s *Server) handleCancelOrder(w http.ResponseWriter, r *http.Request) {
	user, ok := userFromContext(r.Context())
	if !ok {
		s.unauthorized(w)
		return
	}

	orderID := strings.TrimSpace(r.PathValue("order_id"))
	if _, err := uuid.Parse(orderID); err != nil {
		s.writeError(w, http.StatusBadRequest, "VALIDATION_ERROR", "Invalid order id")
		return
	}

	s.proxy(w, r, http.MethodDelete, "/api/v1/orders/"+orderID, user.ID)
}

func (s *Server) handleAccount(w http.ResponseWriter, r *http.Request) {
	user, ok := userFromContext(r.Context())
	if !ok {
		s.unauthorized(w)
		return
	}
	s.proxy(w, r, http.MethodGet, "/api/v1/account", user.ID)
}

func (s *Server) proxy(
	w http.ResponseWriter,
	r *http.Request,
	method string,
	path string,
	userID string,
) {
	var body []byte
	if method == http.MethodPost || method == http.MethodPut || method == http.MethodPatch {
		limited := http.MaxBytesReader(w, r.Body, maxOrderBody)
		var err error
		body, err = io.ReadAll(limited)
		if err != nil {
			var maxErr *http.MaxBytesError
			if errors.As(err, &maxErr) {
				s.writeError(w, http.StatusRequestEntityTooLarge, "PAYLOAD_TOO_LARGE", "Request body is too large")
				return
			}
			s.badRequest(w)
			return
		}
		if len(body) == 0 {
			s.badRequest(w)
			return
		}
	}

	ctx, cancel := context.WithTimeout(r.Context(), requestTimeout)
	defer cancel()

	response, err := s.engine.Do(ctx, method, path, userID, body)
	if err != nil {
		s.logger.Error("engine request failed", "method", method, "path", path, "error", err)
		s.writeError(w, http.StatusBadGateway, "UPSTREAM_UNAVAILABLE", "Trading engine is unavailable")
		return
	}

	contentType := response.ContentType
	if contentType == "" {
		contentType = "application/json"
	}
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(response.Status)
	_, _ = w.Write(response.Body)
}

// ── Auth context / middleware ─────────────────────────────────────────────

type userContextKey struct{}

type authenticatedUser struct {
	ID    string
	Email string
}

func (s *Server) requireAuth(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		raw := s.sessionToken(r)
		if raw == "" {
			s.unauthorized(w)
			return
		}

		claims, err := s.tokens.Parse(raw)
		if err != nil {
			s.unauthorized(w)
			return
		}

		user := authenticatedUser{ID: claims.Subject, Email: claims.Email}
		ctx := context.WithValue(r.Context(), userContextKey{}, user)
		next(w, r.WithContext(ctx))
	}
}

func userFromContext(ctx context.Context) (authenticatedUser, bool) {
	user, ok := ctx.Value(userContextKey{}).(authenticatedUser)
	return user, ok
}

func (s *Server) sessionToken(r *http.Request) string {
	if cookie, err := r.Cookie(sessionCookie); err == nil && cookie.Value != "" {
		return cookie.Value
	}

	header := r.Header.Get("Authorization")
	if strings.HasPrefix(header, "Bearer ") {
		return strings.TrimSpace(strings.TrimPrefix(header, "Bearer "))
	}

	return ""
}

func (s *Server) setSessionCookie(w http.ResponseWriter, token string) {
	http.SetCookie(w, &http.Cookie{
		Name:     sessionCookie,
		Value:    token,
		Path:     "/api",
		HttpOnly: true,
		Secure:   s.cfg.CookieSecure,
		SameSite: http.SameSiteLaxMode,
		MaxAge:   int(s.cfg.TokenTTL.Seconds()),
	})
}

func (s *Server) clearSessionCookie(w http.ResponseWriter) {
	http.SetCookie(w, &http.Cookie{
		Name:     sessionCookie,
		Value:    "",
		Path:     "/api",
		HttpOnly: true,
		Secure:   s.cfg.CookieSecure,
		SameSite: http.SameSiteLaxMode,
		MaxAge:   -1,
		Expires:  time.Unix(0, 0),
	})
}

func (s *Server) unauthorized(w http.ResponseWriter) {
	s.writeError(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required")
}

// ── Argon2 concurrency guard ──────────────────────────────────────────────

func (s *Server) runArgon(ctx context.Context, fn func() error) error {
	select {
	case s.argonSlots <- struct{}{}:
		defer func() { <-s.argonSlots }()
		return fn()
	case <-ctx.Done():
		return ctx.Err()
	}
}

// ── Validation / helpers ──────────────────────────────────────────────────

func normalizeEmail(raw string) (string, error) {
	email := strings.ToLower(strings.TrimSpace(raw))
	if email == "" || len(email) > 254 || !strings.Contains(email, "@") {
		return "", errors.New("invalid email")
	}
	address, err := mail.ParseAddress(email)
	if err != nil || address.Address != email {
		return "", errors.New("invalid email")
	}
	return email, nil
}

func normalizeDisplayName(raw, email string) (string, error) {
	displayName := strings.TrimSpace(raw)
	if displayName == "" {
		displayName = strings.Split(email, "@")[0]
	}
	if utf8.RuneCountInString(displayName) > 64 {
		return "", errors.New("display name too long")
	}
	return displayName, nil
}

func decodeJSON(w http.ResponseWriter, r *http.Request, maxBytes int64, destination any) error {
	r.Body = http.MaxBytesReader(w, r.Body, maxBytes)
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()

	if err := decoder.Decode(destination); err != nil {
		return err
	}
	if err := decoder.Decode(&struct{}{}); !errors.Is(err, io.EOF) {
		return errors.New("body must contain a single JSON object")
	}
	return nil
}

func (s *Server) audit(r *http.Request, userID, action string, metadata map[string]any) {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()

	userAgent := r.UserAgent()
	if len(userAgent) > 300 {
		userAgent = userAgent[:300]
	}

	s.users.RecordAudit(ctx, store.AuditEvent{
		UserID:    userID,
		Action:    action,
		IP:        s.clientIP(r),
		UserAgent: userAgent,
		Metadata:  metadata,
	}, s.logger)
}

func (s *Server) clientIP(r *http.Request) string {
	if s.cfg.TrustProxy {
		if forwarded := strings.TrimSpace(r.Header.Get("CF-Connecting-IP")); forwarded != "" {
			return forwarded
		}
		if forwarded := r.Header.Get("X-Forwarded-For"); forwarded != "" {
			return strings.TrimSpace(strings.Split(forwarded, ",")[0])
		}
	}

	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

// ── JSON responses ────────────────────────────────────────────────────────

type errorDetail struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

type errorEnvelope struct {
	Error errorDetail `json:"error"`
}

func (s *Server) badRequest(w http.ResponseWriter) {
	s.writeError(w, http.StatusBadRequest, "BAD_REQUEST", "Invalid request body")
}

func (s *Server) writeError(w http.ResponseWriter, status int, code, message string) {
	s.writeJSON(w, status, errorEnvelope{Error: errorDetail{Code: code, Message: message}})
}

func (s *Server) writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	if status == http.StatusNoContent {
		return
	}
	if err := json.NewEncoder(w).Encode(payload); err != nil {
		s.logger.Warn("encode response failed", "error", err)
	}
}

func (s *Server) handleNotFound(w http.ResponseWriter, r *http.Request) {
	s.writeError(w, http.StatusNotFound, "NOT_FOUND", "Route not found")
}

// ── Middleware ────────────────────────────────────────────────────────────

func (s *Server) requestID(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Request-Id", uuid.NewString())
		next.ServeHTTP(w, r)
	})
}

func (s *Server) securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
		w.Header().Set("Cross-Origin-Resource-Policy", "same-origin")
		w.Header().Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
		if s.cfg.CookieSecure {
			w.Header().Set("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload")
		}
		next.ServeHTTP(w, r)
	})
}

func (s *Server) originGuard(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead && r.Method != http.MethodOptions {
			if origin := strings.TrimRight(strings.TrimSpace(r.Header.Get("Origin")), "/"); origin != "" && !s.cfg.IsAllowedOrigin(origin) {
				s.writeError(w, http.StatusForbidden, "FORBIDDEN", "Origin not allowed")
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}

func (s *Server) generalRateLimit(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !s.generalLimit.allow(s.clientIP(r)) {
			w.Header().Set("Retry-After", "1")
			s.writeError(w, http.StatusTooManyRequests, "RATE_LIMITED", "Too many requests")
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (s *Server) authRateLimit(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !s.authLimit.allow(s.clientIP(r)) {
			w.Header().Set("Retry-After", "60")
			s.writeError(w, http.StatusTooManyRequests, "RATE_LIMITED", "Too many authentication attempts")
			return
		}
		next(w, r)
	}
}

func (s *Server) recoverer(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			if recovered := recover(); recovered != nil {
				s.logger.Error("panic recovered", "panic", recovered, "stack", string(debug.Stack()))
				s.writeError(w, http.StatusInternalServerError, "INTERNAL", "Internal server error")
			}
		}()
		next.ServeHTTP(w, r)
	})
}

type statusWriter struct {
	http.ResponseWriter
	status int
	bytes  int
}

func (w *statusWriter) WriteHeader(status int) {
	if w.status != 0 {
		return
	}
	w.status = status
	w.ResponseWriter.WriteHeader(status)
}

func (w *statusWriter) Write(payload []byte) (int, error) {
	if w.status == 0 {
		w.WriteHeader(http.StatusOK)
	}
	written, err := w.ResponseWriter.Write(payload)
	w.bytes += written
	return written, err
}

func (w *statusWriter) Hijack() (net.Conn, *bufio.ReadWriter, error) {
	hijacker, ok := w.ResponseWriter.(http.Hijacker)
	if !ok {
		return nil, nil, errors.New("response writer does not support hijacking")
	}
	return hijacker.Hijack()
}

func (w *statusWriter) Flush() {
	if flusher, ok := w.ResponseWriter.(http.Flusher); ok {
		flusher.Flush()
	}
}

func (w *statusWriter) Unwrap() http.ResponseWriter {
	return w.ResponseWriter
}

func (s *Server) accessLog(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		started := time.Now()
		writer := &statusWriter{ResponseWriter: w}
		next.ServeHTTP(writer, r)

		status := writer.status
		if status == 0 {
			status = http.StatusOK
		}
		s.logger.Info("http request",
			"method", r.Method,
			"path", r.URL.Path,
			"status", status,
			"bytes", writer.bytes,
			"duration_ms", time.Since(started).Milliseconds(),
			"ip", s.clientIP(r),
			"request_id", writer.Header().Get("X-Request-Id"),
		)
	})
}

// ── Simple per-IP token bucket ────────────────────────────────────────────

type ipEntry struct {
	limiter  *rate.Limiter
	lastSeen time.Time
}

type ipLimiter struct {
	mu        sync.Mutex
	entries   map[string]*ipEntry
	limit     rate.Limit
	burst     int
	lastPrune time.Time
}

func newIPLimiter(limit rate.Limit, burst int) *ipLimiter {
	return &ipLimiter{
		entries:   make(map[string]*ipEntry),
		limit:     limit,
		burst:     burst,
		lastPrune: time.Now(),
	}
}

func (l *ipLimiter) allow(ip string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()

	now := time.Now()
	if now.Sub(l.lastPrune) > 10*time.Minute {
		for key, entry := range l.entries {
			if now.Sub(entry.lastSeen) > 30*time.Minute {
				delete(l.entries, key)
			}
		}
		l.lastPrune = now
	}

	entry, ok := l.entries[ip]
	if !ok {
		entry = &ipEntry{limiter: rate.NewLimiter(l.limit, l.burst)}
		l.entries[ip] = entry
	}
	entry.lastSeen = now

	return entry.limiter.Allow()
}
