// oauth_token.go —— the token endpoint and the bearer check
// (docs/design/mcp-oauth-connector.md, sections 6–8).
//
// Tokens are opaque random strings, stored as hashes, each tied to a grant. Access: 1 hour.
// Refresh: 30 days, rotating — a refresh returns a new pair and kills the old refresh token; a
// second use of an old refresh token revokes the whole grant.

package usecase

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"strings"
	"time"

	"github.com/atmaxmoj/standmeet/internal/owner/entity"
	"github.com/atmaxmoj/standmeet/internal/owner/repo"
)

var (
	// ErrOAuthInvalidGrant —— the code or refresh token is unknown, used, expired, revoked, or
	// does not match the request. Answered as `invalid_grant`.
	ErrOAuthInvalidGrant = errors.New("oauth: invalid grant")
	// ErrOAuthUnsupportedGrant —— a grant_type this server does not do.
	ErrOAuthUnsupportedGrant = errors.New("oauth: unsupported grant type")
)

const (
	oauthGrantCode    = "authorization_code"
	oauthGrantRefresh = "refresh_token"
	oauthAccessTTL    = time.Hour
	oauthRefreshTTL   = 30 * 24 * time.Hour
	oauthBearerPrefix = "Bearer "
)

// TokenRequest —— the form of POST /oauth/token.
type TokenRequest struct {
	GrantType    string
	Code         string
	CodeVerifier string
	RedirectURI  string
	ClientID     string
	RefreshToken string
	Resource     string
}

// TokenResponse —— a successful token response (RFC 6749 section 5.1).
type TokenResponse struct {
	AccessToken  string `json:"access_token"`
	TokenType    string `json:"token_type"`
	RefreshToken string `json:"refresh_token"`
	Scope        string `json:"scope"`
	ExpiresIn    int    `json:"expires_in"`
}

// ExchangeOAuthToken answers POST /oauth/token: a code for tokens, or a refresh.
func ExchangeOAuthToken(
	ctx context.Context, deps OAuthDeps, req *TokenRequest,
) (TokenResponse, error) {
	switch req.GrantType {
	case oauthGrantCode:
		return exchangeCode(ctx, deps, req)
	case oauthGrantRefresh:
		return refreshTokens(ctx, deps, req)
	}
	return TokenResponse{}, ErrOAuthUnsupportedGrant
}

func exchangeCode(
	ctx context.Context, deps OAuthDeps, req *TokenRequest,
) (TokenResponse, error) {
	code, err := takeCode(ctx, deps, req)
	if err != nil {
		return TokenResponse{}, err
	}
	grant, gerr := deps.Repo.CreateGrant(ctx, &entity.OAuthGrant{
		OwnerID: code.OwnerID, ClientID: code.ClientID, ClientName: code.ClientName,
		Scopes: code.Scopes, Resource: code.Resource,
	})
	if gerr != nil {
		return TokenResponse{}, gerr
	}
	return issueTokens(ctx, deps, &grant)
}

// takeCode —— consumes the one-time code. A code that is unknown, expired, already used, or
// presented with the wrong client, redirect URI, resource or verifier is ErrOAuthInvalidGrant;
// either way the code is gone after this call.
func takeCode(ctx context.Context, deps OAuthDeps, req *TokenRequest) (pendingAuth, error) {
	key := oauthCodeKey + hashOAuthSecret(req.Code)
	code, err := decodePending(deps.Stash.Take(ctx, key))
	if errors.Is(err, entity.ErrOAuthRequestGone) {
		return pendingAuth{}, ErrOAuthInvalidGrant
	}
	if err != nil {
		return pendingAuth{}, err
	}
	if !codeMatches(&code, req) {
		return pendingAuth{}, ErrOAuthInvalidGrant
	}
	return code, nil
}

// codeMatches —— the token request is for the client, redirect URI and resource the code was
// issued for, and it knows the PKCE verifier.
func codeMatches(code *pendingAuth, req *TokenRequest) bool {
	return sameClient(req.ClientID, code.ClientID) &&
		req.RedirectURI == code.RedirectURI &&
		sameResource(req.Resource, code.Resource) &&
		pkceMatches(req.CodeVerifier, code.CodeChallenge)
}

// sameClient —— a public client may leave client_id out of a token request; when it sends one it
// must be the grant's.
func sameClient(sent, granted string) bool {
	return sent == "" || sent == granted
}

// pkceMatches —— BASE64URL(SHA256(verifier)) equals the challenge (RFC 7636, S256).
func pkceMatches(verifier, challenge string) bool {
	if verifier == "" {
		return false
	}
	sum := sha256.Sum256([]byte(verifier))
	got := base64.RawURLEncoding.EncodeToString(sum[:])
	return subtle.ConstantTimeCompare([]byte(got), []byte(challenge)) == 1
}

func refreshTokens(
	ctx context.Context, deps OAuthDeps, req *TokenRequest,
) (TokenResponse, error) {
	live, err := liveToken(ctx, deps, req.RefreshToken, entity.OAuthTokenRefresh)
	if err != nil {
		return TokenResponse{}, invalidGrantOr(err)
	}
	if !sameClient(req.ClientID, live.Grant.ClientID) {
		return TokenResponse{}, ErrOAuthInvalidGrant
	}
	if rerr := claimRefresh(ctx, deps, &live.Token, &live.Grant); rerr != nil {
		return TokenResponse{}, rerr
	}
	return issueTokens(ctx, deps, &live.Grant)
}

// claimRefresh —— a refresh token works once. A second use means it leaked or was replayed, so
// the whole grant is revoked.
func claimRefresh(
	ctx context.Context, deps OAuthDeps, tok *entity.OAuthToken, grant *entity.OAuthGrant,
) error {
	first, err := deps.Repo.UseToken(ctx, tok.ID)
	if err != nil {
		return err
	}
	if first {
		return deps.Repo.DeleteExpiredTokens(ctx, grant.ID)
	}
	deps.Log.Warn("oauth: refresh token used twice; revoking the grant",
		"grant", grant.ID, "client", grant.ClientName)
	if _, rerr := deps.Repo.RevokeGrant(ctx, grant.OwnerID, grant.ID); rerr != nil {
		return rerr
	}
	return ErrOAuthInvalidGrant
}

func invalidGrantOr(err error) error {
	if errors.Is(err, entity.ErrOAuthUnauthorized) {
		return ErrOAuthInvalidGrant
	}
	return err
}

// liveToken —— the stored token for a plaintext secret and its grant, when the token is of the
// wanted kind, not expired, and the grant is not revoked. A refresh token already used still
// comes back: the caller decides what a second use means. Else ErrOAuthUnauthorized.
func liveToken(
	ctx context.Context, deps OAuthDeps, secret, kind string,
) (tokenOfGrant, error) {
	tok, err := deps.Repo.GetToken(ctx, hashOAuthSecret(secret))
	if err != nil {
		return tokenOfGrant{}, err
	}
	grant, gerr := deps.Repo.GetGrant(ctx, tok.GrantID)
	if gerr != nil || !usable(&tok, &grant, kind) {
		return tokenOfGrant{}, entity.ErrOAuthUnauthorized
	}
	return tokenOfGrant{Token: tok, Grant: grant}, nil
}

// usable —— the token is of the wanted kind and not expired, and its grant is not revoked.
func usable(tok *entity.OAuthToken, grant *entity.OAuthGrant, kind string) bool {
	return tok.Kind == kind && tok.ExpiresAt.After(time.Now()) && grant.RevokedAt == nil
}

// tokenOfGrant —— a stored token with the grant it belongs to.
type tokenOfGrant struct {
	Token entity.OAuthToken
	Grant entity.OAuthGrant
}

// issueTokens —— a new access + refresh pair for the grant.
func issueTokens(
	ctx context.Context, deps OAuthDeps, grant *entity.OAuthGrant,
) (TokenResponse, error) {
	access, err := newToken(ctx, deps, grant, entity.OAuthTokenAccess, oauthAccessTTL)
	if err != nil {
		return TokenResponse{}, err
	}
	refresh, rerr := newToken(ctx, deps, grant, entity.OAuthTokenRefresh, oauthRefreshTTL)
	if rerr != nil {
		return TokenResponse{}, rerr
	}
	return TokenResponse{
		AccessToken: access, RefreshToken: refresh, TokenType: "Bearer",
		ExpiresIn: int(oauthAccessTTL.Seconds()), Scope: strings.Join(grant.Scopes, " "),
	}, nil
}

func newToken(
	ctx context.Context, deps OAuthDeps, grant *entity.OAuthGrant, kind string, ttl time.Duration,
) (string, error) {
	secret, err := randomOAuthSecret("sm" + kind[:1] + "_")
	if err != nil {
		return "", err
	}
	return secret, deps.Repo.CreateToken(ctx, &repo.NewOAuthToken{
		OwnerID: grant.OwnerID, GrantID: grant.ID, Kind: kind,
		Hash: hashOAuthSecret(secret), ExpiresAt: time.Now().Add(ttl),
	})
}

// VerifyBearer —— who an access token stands for and what it may do. The audience check is the
// grant's resource: it must be this instance's MCP URL. Every failure is ErrOAuthUnauthorized.
func VerifyBearer(ctx context.Context, deps OAuthDeps, token string) (VerifiedKey, error) {
	iss, err := loadIssuer(ctx, deps)
	if err != nil {
		return VerifiedKey{}, entity.ErrOAuthUnauthorized
	}
	live, terr := liveToken(ctx, deps, token, entity.OAuthTokenAccess)
	if terr != nil || live.Grant.Resource != iss.resource() {
		return VerifiedKey{}, entity.ErrOAuthUnauthorized
	}
	if uerr := deps.Repo.TouchGrant(ctx, live.Grant.ID); uerr != nil {
		deps.Log.Warn("oauth: touch grant (non-fatal)", "err", uerr)
	}
	grant := live.Grant
	return VerifiedKey{
		OwnerID: grant.OwnerID, Client: grant.ClientName, Scopes: grant.Scopes, Tools: []string{},
	}, nil
}

// VerifyMCPCredential —— the one check on the owner MCP endpoint: a Bearer token is an OAuth
// access token (a hosted client); anything else must be a Sigv1 signature (a local program
// holding the owner's key).
func VerifyMCPCredential(
	ctx context.Context, keys KeypairDeps, oauth OAuthDeps, req *SignedRequest,
) (VerifiedKey, error) {
	if token, ok := strings.CutPrefix(req.Header, oauthBearerPrefix); ok {
		return VerifyBearer(ctx, oauth, token)
	}
	return VerifySigv1(ctx, keys, req)
}

// ListOAuthGrants —— the owner's live grants: what hosted apps can reach the instance.
func ListOAuthGrants(
	ctx context.Context, deps OAuthDeps, ownerID string,
) ([]entity.OAuthGrant, error) {
	return deps.Repo.ListGrants(ctx, ownerID)
}

// RevokeOAuthGrant —— kills the grant and, with it, every token of the grant.
func RevokeOAuthGrant(ctx context.Context, deps OAuthDeps, ownerID, grantID string) error {
	found, err := deps.Repo.RevokeGrant(ctx, ownerID, grantID)
	if err != nil {
		return err
	}
	if !found {
		return entity.ErrOAuthGrantNotFound
	}
	return nil
}
