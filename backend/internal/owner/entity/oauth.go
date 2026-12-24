// oauth.go —— OAuth on the owner MCP endpoint (docs/design/mcp-oauth-connector.md): the client a
// hosted chat app registers as, the grant the owner gives it, and the tokens of that grant.

package entity

import (
	"errors"
	"time"
)

// OAuth token kinds, as stored in oauth_tokens.kind.
const (
	OAuthTokenAccess  = "access"
	OAuthTokenRefresh = "refresh"
)

var (
	// ErrOAuthNotReady —— the instance has no owner yet, so it has no issuer.
	ErrOAuthNotReady = errors.New("oauth: instance has no owner")
	// ErrOAuthClient —— the client or its redirect URI is not acceptable. The caller must not
	// redirect to the redirect URI.
	ErrOAuthClient = errors.New("oauth: client or redirect URI refused")
	// ErrOAuthRequestGone —— the authorization request expired or was already decided.
	ErrOAuthRequestGone = errors.New("oauth: authorization request not found")
	// ErrOAuthGrantNotFound —— no live grant with that id for this owner.
	ErrOAuthGrantNotFound = errors.New("oauth: grant not found")
	// ErrOAuthUnauthorized —— a bearer token that is unknown, expired, revoked or for another
	// resource. The caller answers 401.
	ErrOAuthUnauthorized = errors.New("oauth: unauthorized")
)

// OAuthClient —— a client that may ask for authorization: registered here, or described by a
// Client ID Metadata Document.
type OAuthClient struct {
	ClientID     string
	Name         string
	RedirectURIs []string
}

// OAuthGrant —— one consent: which client, which scopes, for which resource.
type OAuthGrant struct {
	CreatedAt  time.Time
	LastUsedAt *time.Time
	RevokedAt  *time.Time
	ID         string
	OwnerID    string
	ClientID   string
	ClientName string
	Resource   string
	Scopes     []string
}

// OAuthToken —— one stored token (its hash, never the plaintext).
type OAuthToken struct {
	ExpiresAt time.Time
	UsedAt    *time.Time
	ID        string
	OwnerID   string
	GrantID   string
	Kind      string
}
