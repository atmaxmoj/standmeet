// oauth.go —— OAuthRepo wraps the sqlc queries for oauth_clients / oauth_grants / oauth_tokens
// (docs/design/mcp-oauth-connector.md, section 8).

package repo

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/atmaxmoj/standmeet/internal/infra/pgstore"
	"github.com/atmaxmoj/standmeet/internal/owner/db"
	"github.com/atmaxmoj/standmeet/internal/owner/entity"
)

// OAuthRepo —— storage for OAuth clients, grants and tokens.
type OAuthRepo struct {
	pool *pgstore.Pool
}

// NewOAuthRepo constructs one.
func NewOAuthRepo(pool *pgstore.Pool) *OAuthRepo {
	return &OAuthRepo{pool: pool}
}

// CreateClient stores a client from Dynamic Client Registration.
func (r *OAuthRepo) CreateClient(
	ctx context.Context, ownerID string, c *entity.OAuthClient,
) error {
	ownerUUID, err := pgstore.ParseUUID(ownerID)
	if err != nil {
		return fmt.Errorf("parse owner id: %w", err)
	}
	if _, cerr := db.New(r.pool).CreateOAuthClient(ctx, db.CreateOAuthClientParams{
		OwnerID: ownerUUID, ClientID: c.ClientID, ClientName: c.Name,
		RedirectUris: c.RedirectURIs,
	}); cerr != nil {
		return fmt.Errorf("create oauth client: %w", cerr)
	}
	return nil
}

// GetClient returns a registered client; ErrOAuthClient when there is none.
func (r *OAuthRepo) GetClient(ctx context.Context, clientID string) (entity.OAuthClient, error) {
	row, err := db.New(r.pool).GetOAuthClient(ctx, clientID)
	if errors.Is(err, pgx.ErrNoRows) {
		return entity.OAuthClient{}, entity.ErrOAuthClient
	}
	if err != nil {
		return entity.OAuthClient{}, fmt.Errorf("get oauth client: %w", err)
	}
	return entity.OAuthClient{
		ClientID: row.ClientID, Name: row.ClientName, RedirectURIs: row.RedirectUris,
	}, nil
}

// CreateGrant stores one consent.
func (r *OAuthRepo) CreateGrant(
	ctx context.Context, g *entity.OAuthGrant,
) (entity.OAuthGrant, error) {
	ownerUUID, err := pgstore.ParseUUID(g.OwnerID)
	if err != nil {
		return entity.OAuthGrant{}, fmt.Errorf("parse owner id: %w", err)
	}
	row, cerr := db.New(r.pool).CreateOAuthGrant(ctx, db.CreateOAuthGrantParams{
		OwnerID: ownerUUID, ClientID: g.ClientID, ClientName: g.ClientName,
		Scopes: g.Scopes, Resource: g.Resource,
	})
	if cerr != nil {
		return entity.OAuthGrant{}, fmt.Errorf("create oauth grant: %w", cerr)
	}
	return toDomainGrant(&row), nil
}

// ListGrants returns the owner's live grants, newest first.
func (r *OAuthRepo) ListGrants(ctx context.Context, ownerID string) ([]entity.OAuthGrant, error) {
	ownerUUID, err := pgstore.ParseUUID(ownerID)
	if err != nil {
		return nil, fmt.Errorf("parse owner id: %w", err)
	}
	rows, lerr := db.New(r.pool).ListOAuthGrants(ctx, ownerUUID)
	if lerr != nil {
		return nil, fmt.Errorf("list oauth grants: %w", lerr)
	}
	out := make([]entity.OAuthGrant, 0, len(rows))
	for i := range rows {
		out = append(out, toDomainGrant(&rows[i]))
	}
	return out, nil
}

// GetGrant returns a grant by id, revoked or not; ErrOAuthGrantNotFound when there is none.
func (r *OAuthRepo) GetGrant(ctx context.Context, grantID string) (entity.OAuthGrant, error) {
	grantUUID, err := pgstore.ParseUUID(grantID)
	if err != nil {
		return entity.OAuthGrant{}, entity.ErrOAuthGrantNotFound
	}
	row, gerr := db.New(r.pool).GetOAuthGrant(ctx, grantUUID)
	if errors.Is(gerr, pgx.ErrNoRows) {
		return entity.OAuthGrant{}, entity.ErrOAuthGrantNotFound
	}
	if gerr != nil {
		return entity.OAuthGrant{}, fmt.Errorf("get oauth grant: %w", gerr)
	}
	return toDomainGrant(&row), nil
}

// TouchGrant records that the grant was just used.
func (r *OAuthRepo) TouchGrant(ctx context.Context, grantID string) error {
	grantUUID, err := pgstore.ParseUUID(grantID)
	if err != nil {
		return fmt.Errorf("parse grant id: %w", err)
	}
	if terr := db.New(r.pool).TouchOAuthGrant(ctx, grantUUID); terr != nil {
		return fmt.Errorf("touch oauth grant: %w", terr)
	}
	return nil
}

// RevokeGrant marks the owner's grant revoked. Reports whether a live grant was there.
func (r *OAuthRepo) RevokeGrant(ctx context.Context, ownerID, grantID string) (bool, error) {
	ownerUUID, err := pgstore.ParseUUID(ownerID)
	if err != nil {
		return false, fmt.Errorf("parse owner id: %w", err)
	}
	grantUUID, gerr := pgstore.ParseUUID(grantID)
	if gerr != nil {
		return false, fmt.Errorf("%w: %w", entity.ErrOAuthGrantNotFound, gerr)
	}
	n, rerr := db.New(r.pool).RevokeOAuthGrant(ctx, db.RevokeOAuthGrantParams{
		ID: grantUUID, OwnerID: ownerUUID,
	})
	if rerr != nil {
		return false, fmt.Errorf("revoke oauth grant: %w", rerr)
	}
	return n > 0, nil
}

// NewOAuthToken —— CreateToken's input.
type NewOAuthToken struct {
	ExpiresAt time.Time
	OwnerID   string
	GrantID   string
	Kind      string
	Hash      string
}

// CreateToken stores one token hash.
func (r *OAuthRepo) CreateToken(ctx context.Context, t *NewOAuthToken) error {
	ownerUUID, err := pgstore.ParseUUID(t.OwnerID)
	if err != nil {
		return fmt.Errorf("parse owner id: %w", err)
	}
	grantUUID, gerr := pgstore.ParseUUID(t.GrantID)
	if gerr != nil {
		return fmt.Errorf("parse grant id: %w", gerr)
	}
	if cerr := db.New(r.pool).CreateOAuthToken(ctx, db.CreateOAuthTokenParams{
		OwnerID: ownerUUID, GrantID: grantUUID, Kind: t.Kind, TokenHash: t.Hash,
		ExpiresAt: pgtype.Timestamptz{Time: t.ExpiresAt, Valid: true},
	}); cerr != nil {
		return fmt.Errorf("create oauth token: %w", cerr)
	}
	return nil
}

// GetToken returns the token with that hash; ErrOAuthUnauthorized when there is none.
func (r *OAuthRepo) GetToken(ctx context.Context, hash string) (entity.OAuthToken, error) {
	row, err := db.New(r.pool).GetOAuthTokenByHash(ctx, hash)
	if errors.Is(err, pgx.ErrNoRows) {
		return entity.OAuthToken{}, entity.ErrOAuthUnauthorized
	}
	if err != nil {
		return entity.OAuthToken{}, fmt.Errorf("get oauth token: %w", err)
	}
	return entity.OAuthToken{
		ID: pgstore.FormatUUID(row.ID), OwnerID: pgstore.FormatUUID(row.OwnerID),
		GrantID: pgstore.FormatUUID(row.GrantID), Kind: row.Kind,
		ExpiresAt: row.ExpiresAt.Time, UsedAt: tsPtr(row.UsedAt),
	}, nil
}

// UseToken marks a token used. Reports whether this call was the first use.
func (r *OAuthRepo) UseToken(ctx context.Context, tokenID string) (bool, error) {
	tokenUUID, err := pgstore.ParseUUID(tokenID)
	if err != nil {
		return false, fmt.Errorf("parse token id: %w", err)
	}
	n, uerr := db.New(r.pool).UseOAuthToken(ctx, tokenUUID)
	if uerr != nil {
		return false, fmt.Errorf("use oauth token: %w", uerr)
	}
	return n > 0, nil
}

// DeleteExpiredTokens removes the grant's tokens that are past their expiry.
func (r *OAuthRepo) DeleteExpiredTokens(ctx context.Context, grantID string) error {
	grantUUID, err := pgstore.ParseUUID(grantID)
	if err != nil {
		return fmt.Errorf("parse grant id: %w", err)
	}
	if derr := db.New(r.pool).DeleteExpiredOAuthTokens(ctx, grantUUID); derr != nil {
		return fmt.Errorf("delete expired oauth tokens: %w", derr)
	}
	return nil
}

func toDomainGrant(r *db.OauthGrant) entity.OAuthGrant {
	return entity.OAuthGrant{
		ID: pgstore.FormatUUID(r.ID), OwnerID: pgstore.FormatUUID(r.OwnerID),
		ClientID: r.ClientID, ClientName: r.ClientName, Scopes: r.Scopes, Resource: r.Resource,
		CreatedAt: r.CreatedAt.Time, LastUsedAt: tsPtr(r.LastUsedAt), RevokedAt: tsPtr(r.RevokedAt),
	}
}
