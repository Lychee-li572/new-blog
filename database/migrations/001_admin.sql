-- Run as the database owner, never as the application role.
BEGIN;
CREATE SCHEMA IF NOT EXISTS blog_auth;
REVOKE ALL ON SCHEMA blog_auth FROM PUBLIC;
CREATE TABLE IF NOT EXISTS blog_auth.admin_users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email text NOT NULL UNIQUE CHECK (email = lower(btrim(email)) AND length(email) BETWEEN 3 AND 254),
    password_hash text NOT NULL CHECK (password_hash LIKE '$argon2id$%'),
    enabled boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS blog_auth.admin_sessions (
    token_hash bytea PRIMARY KEY CHECK (octet_length(token_hash) = 32),
    admin_id uuid NOT NULL REFERENCES blog_auth.admin_users(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL CHECK (expires_at > created_at)
);
CREATE INDEX IF NOT EXISTS admin_sessions_expiry ON blog_auth.admin_sessions(expires_at);
CREATE INDEX IF NOT EXISTS admin_sessions_user ON blog_auth.admin_sessions(admin_id);
CREATE TABLE IF NOT EXISTS blog_auth.login_limits (
    bucket bytea PRIMARY KEY CHECK (octet_length(bucket) = 32),
    attempts integer NOT NULL CHECK (attempts > 0),
    reset_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS login_limits_expiry ON blog_auth.login_limits(reset_at);
GRANT USAGE ON SCHEMA blog_auth TO blogauth;
GRANT SELECT ON blog_auth.admin_users TO blogauth;
GRANT SELECT, INSERT, DELETE ON blog_auth.admin_sessions TO blogauth;
GRANT SELECT, INSERT, UPDATE, DELETE ON blog_auth.login_limits TO blogauth;
COMMIT;
