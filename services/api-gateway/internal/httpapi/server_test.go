package httpapi

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"golang.org/x/time/rate"

	"zarx-exchange/api-gateway/internal/config"
)

func TestIPLimiterBurstIsPerIP(t *testing.T) {
	limiter := newIPLimiter(rate.Every(time.Hour), 2)

	if !limiter.allow("203.0.113.10") {
		t.Fatal("first request should be allowed")
	}
	if !limiter.allow("203.0.113.10") {
		t.Fatal("second request should be allowed")
	}
	if limiter.allow("203.0.113.10") {
		t.Fatal("third request should be rejected")
	}
	if !limiter.allow("203.0.113.11") {
		t.Fatal("a different IP must have its own bucket")
	}
}

func TestOriginGuardRejectsDisallowedOrigin(t *testing.T) {
	server := &Server{cfg: config.Config{AllowedOrigins: []string{"http://localhost:3000"}}}
	next := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	})
	handler := server.originGuard(next)

	request := httptest.NewRequest(http.MethodPost, "/api/v1/orders", nil)
	request.Header.Set("Origin", "https://evil.example")
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)

	if recorder.Code != http.StatusForbidden {
		t.Fatalf("expected 403, got %d", recorder.Code)
	}
}

func TestOriginGuardAllowsConfiguredOrigin(t *testing.T) {
	server := &Server{cfg: config.Config{AllowedOrigins: []string{"http://localhost:3000"}}}
	next := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	})
	handler := server.originGuard(next)

	request := httptest.NewRequest(http.MethodPost, "/api/v1/orders", nil)
	request.Header.Set("Origin", "http://localhost:3000")
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)

	if recorder.Code != http.StatusNoContent {
		t.Fatalf("expected 204, got %d", recorder.Code)
	}
}

func TestNormalizeEmail(t *testing.T) {
	email, err := normalizeEmail("  Sara@Example.COM ")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if email != "sara@example.com" {
		t.Fatalf("expected normalized email, got %q", email)
	}

	for _, invalid := range []string{"", "not-an-email", "Sara <sara@example.com>"} {
		if _, err := normalizeEmail(invalid); err == nil {
			t.Fatalf("expected %q to be rejected", invalid)
		}
	}
}

func TestNormalizeDisplayNameFallsBackToEmailLocalPart(t *testing.T) {
	name, err := normalizeDisplayName("   ", "sara@example.com")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if name != "sara" {
		t.Fatalf("expected email local part, got %q", name)
	}
}
