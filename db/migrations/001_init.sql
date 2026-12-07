-- ─────────────────────────────────────────────────────────────
-- ZarX Exchange — initial schema
-- Executed automatically by the Postgres image on first boot.
-- The file must stay idempotent-friendly for fresh volumes; existing
-- deployments should use a real migration runner.
-- ─────────────────────────────────────────────────────────────

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email         text NOT NULL,
    password_hash text NOT NULL,
    display_name  text NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT users_email_length CHECK (char_length(email) BETWEEN 3 AND 254),
    CONSTRAINT users_email_lowercase CHECK (email = lower(email)),
    CONSTRAINT users_display_name_length CHECK (char_length(display_name) BETWEEN 1 AND 64),
    CONSTRAINT users_password_hash_length CHECK (char_length(password_hash) BETWEEN 50 AND 255)
);

-- Case-insensitive uniqueness without relying on the citext extension.
CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_idx ON users (lower(email));

CREATE TABLE IF NOT EXISTS audit_events (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id    uuid REFERENCES users (id) ON DELETE SET NULL,
    action     text NOT NULL,
    ip         text,
    user_agent text,
    metadata   jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT audit_action_length CHECK (char_length(action) BETWEEN 1 AND 64),
    CONSTRAINT audit_ip_length CHECK (ip IS NULL OR char_length(ip) <= 64),
    CONSTRAINT audit_user_agent_length CHECK (user_agent IS NULL OR char_length(user_agent) <= 512),
    CONSTRAINT audit_metadata_object CHECK (jsonb_typeof(metadata) = 'object')
);

CREATE INDEX IF NOT EXISTS audit_events_user_created_idx
    ON audit_events (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS audit_events_created_idx
    ON audit_events (created_at DESC);

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS users_set_updated_at ON users;
CREATE TRIGGER users_set_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();

-- Defence in depth: the application only needs DML, not schema ownership
-- through the runtime role. The container's owner role is used for setup.
REVOKE ALL ON TABLE users FROM PUBLIC;
REVOKE ALL ON TABLE audit_events FROM PUBLIC;
REVOKE ALL ON SEQUENCE audit_events_id_seq FROM PUBLIC;

COMMENT ON TABLE users IS 'ZarX login identities. Paper-trading balances live in the matching engine.';
COMMENT ON TABLE audit_events IS 'Append-only security audit trail for authentication and trading actions.';
