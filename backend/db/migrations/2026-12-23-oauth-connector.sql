-- 2026-12-23-oauth-connector.sql — OAuth on the owner MCP endpoint
-- (docs/design/mcp-oauth-connector.md, section 8). Reentrant: safe to run on a database that
-- already has it.
--
-- A hosted chat app (claude.ai, ChatGPT, the Gemini app) holds no owner key. It gets a token
-- through OAuth instead. Three tables, all new; no existing table changes, so an instance with no
-- connector behaves as before.
--
--   oauth_clients — clients that registered themselves (Dynamic Client Registration).
--   oauth_grants  — one row per consent the owner gave; revoking the row kills its tokens.
--   oauth_tokens  — access and refresh tokens, stored as SHA-256 hashes.
-- events: none (owner credentials; no consumer)
CREATE TABLE IF NOT EXISTS oauth_clients (
    id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id      uuid        NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    client_id     text        UNIQUE NOT NULL,
    client_name   text        NOT NULL,
    redirect_uris text[]      NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS oauth_grants (
    id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id     uuid        NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    client_id    text        NOT NULL,
    client_name  text        NOT NULL,
    scopes       text[]      NOT NULL,
    resource     text        NOT NULL,
    created_at   timestamptz NOT NULL DEFAULT now(),
    last_used_at timestamptz,
    revoked_at   timestamptz
);
CREATE INDEX IF NOT EXISTS oauth_grants_owner_idx ON oauth_grants (owner_id, created_at DESC);

CREATE TABLE IF NOT EXISTS oauth_tokens (
    id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id   uuid        NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    grant_id   uuid        NOT NULL REFERENCES oauth_grants(id) ON DELETE CASCADE,
    kind       text        NOT NULL CHECK (kind IN ('access', 'refresh')),
    token_hash text        UNIQUE NOT NULL,
    expires_at timestamptz NOT NULL,
    used_at    timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS oauth_tokens_grant_idx ON oauth_tokens (grant_id);
