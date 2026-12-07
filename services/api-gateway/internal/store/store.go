package store

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	ErrEmailTaken = errors.New("email already registered")
	ErrNotFound   = errors.New("not found")
)

type User struct {
	ID          string    `json:"id"`
	Email       string    `json:"email"`
	DisplayName string    `json:"display_name"`
	CreatedAt   time.Time `json:"created_at"`
}

type Store struct {
	pool *pgxpool.Pool
}

func New(ctx context.Context, databaseURL string) (*Store, error) {
	cfg, err := pgxpool.ParseConfig(databaseURL)
	if err != nil {
		return nil, fmt.Errorf("parse database url: %w", err)
	}
	cfg.MaxConns = 10
	cfg.MinConns = 1
	cfg.MaxConnLifetime = 30 * time.Minute
	cfg.MaxConnIdleTime = 5 * time.Minute

	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, fmt.Errorf("create pool: %w", err)
	}

	return &Store{pool: pool}, nil
}

func (s *Store) Close() {
	s.pool.Close()
}

func (s *Store) Ping(ctx context.Context) error {
	return s.pool.Ping(ctx)
}

// WaitForSchema tolerates Postgres starting (and running init scripts) after
// the gateway process. It returns once the users table is queryable.
func (s *Store) WaitForSchema(ctx context.Context) error {
	for attempt := 1; attempt <= 30; attempt++ {
		queryCtx, cancel := context.WithTimeout(ctx, 2*time.Second)
		var exists bool
		err := s.pool.QueryRow(queryCtx, "SELECT to_regclass('public.users') IS NOT NULL").Scan(&exists)
		cancel()

		if err == nil && exists {
			return nil
		}

		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(time.Second):
		}
	}

	return errors.New("database schema was not ready after 30 attempts")
}

func (s *Store) CreateUser(ctx context.Context, email, passwordHash, displayName string) (User, error) {
	const query = `
		INSERT INTO users (email, password_hash, display_name)
		VALUES ($1, $2, $3)
		RETURNING id, email, display_name, created_at`

	var user User
	err := s.pool.QueryRow(ctx, query, email, passwordHash, displayName).
		Scan(&user.ID, &user.Email, &user.DisplayName, &user.CreatedAt)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			return User{}, ErrEmailTaken
		}
		return User{}, fmt.Errorf("insert user: %w", err)
	}

	return user, nil
}

func (s *Store) GetUserByEmail(ctx context.Context, email string) (User, string, error) {
	const query = `
		SELECT id, email, display_name, created_at, password_hash
		FROM users
		WHERE lower(email) = lower($1)
		LIMIT 1`

	var user User
	var passwordHash string
	err := s.pool.QueryRow(ctx, query, email).
		Scan(&user.ID, &user.Email, &user.DisplayName, &user.CreatedAt, &passwordHash)
	if errors.Is(err, pgx.ErrNoRows) {
		return User{}, "", ErrNotFound
	}
	if err != nil {
		return User{}, "", fmt.Errorf("get user by email: %w", err)
	}

	return user, passwordHash, nil
}

func (s *Store) GetUserByID(ctx context.Context, id string) (User, error) {
	const query = `
		SELECT id, email, display_name, created_at
		FROM users
		WHERE id = $1
		LIMIT 1`

	var user User
	err := s.pool.QueryRow(ctx, query, id).
		Scan(&user.ID, &user.Email, &user.DisplayName, &user.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return User{}, ErrNotFound
	}
	if err != nil {
		return User{}, fmt.Errorf("get user by id: %w", err)
	}

	return user, nil
}

type AuditEvent struct {
	UserID    string
	Action    string
	IP        string
	UserAgent string
	Metadata  map[string]any
}

func (s *Store) RecordAudit(ctx context.Context, event AuditEvent, logger *slog.Logger) {
	metadata := event.Metadata
	if metadata == nil {
		metadata = map[string]any{}
	}
	payload, err := json.Marshal(metadata)
	if err != nil {
		logger.Warn("could not marshal audit metadata", "error", err)
		return
	}

	var userID any
	if event.UserID != "" {
		userID = event.UserID
	}

	_, err = s.pool.Exec(
		ctx,
		`INSERT INTO audit_events (user_id, action, ip, user_agent, metadata)
		 VALUES (NULLIF($1, '')::uuid, $2, $3, $4, $5)`,
		userID,
		event.Action,
		event.IP,
		event.UserAgent,
		string(payload),
	)
	if err != nil {
		logger.Warn("failed to write audit event", "action", event.Action, "error", err)
	}
}
