package config

import (
	"errors"
	"os"
	"strings"
	"time"
)

// Config contains every runtime setting the gateway needs. Secrets are only
// read from the environment and are never logged.
type Config struct {
	Addr           string
	DatabaseURL    string
	JWTSecret      string
	EngineURL      string
	AllowedOrigins []string
	CookieSecure   bool
	TrustProxy     bool
	TokenTTL       time.Duration
}

func Load() (Config, error) {
	cfg := Config{
		Addr:           ":" + getenv("PORT", "8080"),
		DatabaseURL:    strings.TrimSpace(os.Getenv("DATABASE_URL")),
		JWTSecret:      strings.TrimSpace(os.Getenv("JWT_SECRET")),
		EngineURL:      strings.TrimRight(getenv("ENGINE_URL", "http://localhost:8081"), "/"),
		AllowedOrigins: splitOrigins(getenv("FRONTEND_ORIGIN", "http://localhost:3000")),
		CookieSecure:   getBool("COOKIE_SECURE", false),
		TrustProxy:     getBool("TRUST_PROXY", false),
		TokenTTL:       12 * time.Hour,
	}

	if cfg.DatabaseURL == "" {
		return cfg, errors.New("DATABASE_URL is required")
	}
	if len(cfg.JWTSecret) < 32 {
		return cfg, errors.New("JWT_SECRET must be at least 32 characters")
	}
	if len(cfg.AllowedOrigins) == 0 {
		return cfg, errors.New("FRONTEND_ORIGIN must contain at least one origin")
	}

	return cfg, nil
}

func (c Config) IsAllowedOrigin(origin string) bool {
	origin = strings.TrimRight(strings.TrimSpace(origin), "/")
	for _, allowed := range c.AllowedOrigins {
		if origin == allowed {
			return true
		}
	}
	return false
}

func splitOrigins(raw string) []string {
	parts := strings.Split(raw, ",")
	origins := make([]string, 0, len(parts))
	for _, part := range parts {
		origin := strings.TrimRight(strings.TrimSpace(part), "/")
		if origin != "" {
			origins = append(origins, origin)
		}
	}
	return origins
}

func getenv(key, fallback string) string {
	if value := strings.TrimSpace(os.Getenv(key)); value != "" {
		return value
	}
	return fallback
}

func getBool(key string, fallback bool) bool {
	value := strings.ToLower(strings.TrimSpace(os.Getenv(key)))
	switch value {
	case "1", "true", "yes", "on":
		return true
	case "0", "false", "no", "off":
		return false
	default:
		return fallback
	}
}
