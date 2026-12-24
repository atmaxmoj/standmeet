-- name: CreateOAuthClient :one
INSERT INTO oauth_clients (owner_id, client_id, client_name, redirect_uris)
VALUES ($1, $2, $3, $4)
RETURNING *;

-- name: GetOAuthClient :one
SELECT * FROM oauth_clients WHERE client_id = $1;

-- name: CreateOAuthGrant :one
INSERT INTO oauth_grants (owner_id, client_id, client_name, scopes, resource)
VALUES ($1, $2, $3, $4, $5)
RETURNING *;

-- name: ListOAuthGrants :many
SELECT * FROM oauth_grants
WHERE owner_id = $1 AND revoked_at IS NULL
ORDER BY created_at DESC;

-- name: GetOAuthGrant :one
SELECT * FROM oauth_grants WHERE id = $1;

-- name: TouchOAuthGrant :exec
UPDATE oauth_grants SET last_used_at = now() WHERE id = $1;

-- name: RevokeOAuthGrant :execrows
UPDATE oauth_grants SET revoked_at = now()
WHERE id = $1 AND owner_id = $2 AND revoked_at IS NULL;

-- name: CreateOAuthToken :exec
INSERT INTO oauth_tokens (owner_id, grant_id, kind, token_hash, expires_at)
VALUES ($1, $2, $3, $4, $5);

-- name: GetOAuthTokenByHash :one
SELECT * FROM oauth_tokens WHERE token_hash = $1;

-- name: UseOAuthToken :execrows
UPDATE oauth_tokens SET used_at = now() WHERE id = $1 AND used_at IS NULL;

-- name: DeleteExpiredOAuthTokens :exec
DELETE FROM oauth_tokens WHERE grant_id = $1 AND expires_at < now();
