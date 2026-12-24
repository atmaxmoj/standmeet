// oauth.go —— OAuth on the owner MCP endpoint (docs/design/mcp-oauth-connector.md): who the
// issuer is, the two discovery documents, and the 401 challenge that points a client at them.
//
// The instance is the resource server (`<public-url>/mcp`) and the authorization server (issuer
// `<public-url>`). Every URL here derives from the owner's public URL: one source, no copy.

package usecase

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"log/slog"
	"strings"
	"time"

	fp "github.com/atmaxmoj/standmeet/internal/infra/facadeparity"
	"github.com/atmaxmoj/standmeet/internal/owner/entity"
	"github.com/atmaxmoj/standmeet/internal/owner/repo"
)

// OAuthDeps —— what the OAuth use cases need.
type OAuthDeps struct {
	Repo   *repo.OAuthRepo
	Owners SoleOwnerLookup
	Stash  OAuthStash
	// Fetch reads a Client ID Metadata Document. The composition root supplies it with the
	// egress guard on (no private address, no redirect, a size limit, a timeout).
	Fetch func(ctx context.Context, url string) ([]byte, error)
	Log   *slog.Logger
}

// OAuthStash —— short-lived values: a pending authorization request, a one-time code. Implemented
// in the composition root (Redis).
type OAuthStash interface {
	Put(ctx context.Context, key, value string, ttl time.Duration) error
	// Get returns the value; entity.ErrOAuthRequestGone when the key is absent or expired.
	Get(ctx context.Context, key string) (string, error)
	// Take returns the value and deletes it in one step; entity.ErrOAuthRequestGone when absent.
	Take(ctx context.Context, key string) (string, error)
}

const (
	oauthPathMCP       = "/mcp"
	oauthPathAuthorize = "/oauth/authorize"
	oauthPathToken     = "/oauth/token"
	oauthPathRegister  = "/oauth/register"
	oauthPathResource  = "/.well-known/oauth-protected-resource/mcp"
	oauthRandomBytes   = 32
)

// connectorScopes —— the classes a connector may have (design section 7). The other classes stay
// on the Sigv1 path.
func connectorScopes() []string {
	return []string{string(fp.DangerRead), string(fp.DangerWrite)}
}

// oauthIssuer —— the instance as an authorization server: its owner and its public URL.
type oauthIssuer struct {
	OwnerID string
	URL     string
}

func (i oauthIssuer) resource() string { return i.URL + oauthPathMCP }

// loadIssuer —— the issuer, from the sole owner's public URL. ErrOAuthNotReady before the claim.
func loadIssuer(ctx context.Context, deps OAuthDeps) (oauthIssuer, error) {
	sole, err := resolveSoleOwner(ctx, deps.Owners)
	if err != nil {
		return oauthIssuer{}, fmt.Errorf("%w: %w", entity.ErrOAuthNotReady, err)
	}
	if sole.PublicURL == "" {
		return oauthIssuer{}, entity.ErrOAuthNotReady
	}
	return oauthIssuer{OwnerID: sole.ID, URL: strings.TrimRight(sole.PublicURL, "/")}, nil
}

// ProtectedResourceMetadata —— RFC 9728: who issues tokens for /mcp.
type ProtectedResourceMetadata struct {
	Resource             string   `json:"resource"`
	AuthorizationServers []string `json:"authorization_servers"`
	ScopesSupported      []string `json:"scopes_supported"`
	BearerMethods        []string `json:"bearer_methods_supported"`
}

// OAuthResourceMetadata —— the protected resource metadata of this instance.
func OAuthResourceMetadata(
	ctx context.Context, deps OAuthDeps,
) (ProtectedResourceMetadata, error) {
	iss, err := loadIssuer(ctx, deps)
	if err != nil {
		return ProtectedResourceMetadata{}, err
	}
	return ProtectedResourceMetadata{
		Resource: iss.resource(), AuthorizationServers: []string{iss.URL},
		ScopesSupported: connectorScopes(), BearerMethods: []string{"header"},
	}, nil
}

// AuthorizationServerMetadata —— RFC 8414. The less usual fields are explained in the design,
// section 4.3.
type AuthorizationServerMetadata struct {
	Issuer                string   `json:"issuer"`
	AuthorizationEndpoint string   `json:"authorization_endpoint"`
	TokenEndpoint         string   `json:"token_endpoint"`
	RegistrationEndpoint  string   `json:"registration_endpoint"`
	ResponseTypes         []string `json:"response_types_supported"`
	GrantTypes            []string `json:"grant_types_supported"`
	ChallengeMethods      []string `json:"code_challenge_methods_supported"`
	TokenAuthMethods      []string `json:"token_endpoint_auth_methods_supported"`
	ScopesSupported       []string `json:"scopes_supported"`
	ClientIDMetadata      bool     `json:"client_id_metadata_document_supported"`
	IssParameter          bool     `json:"authorization_response_iss_parameter_supported"`
}

// OAuthServerMetadata —— the authorization server metadata of this instance.
func OAuthServerMetadata(
	ctx context.Context, deps OAuthDeps,
) (AuthorizationServerMetadata, error) {
	iss, err := loadIssuer(ctx, deps)
	if err != nil {
		return AuthorizationServerMetadata{}, err
	}
	return AuthorizationServerMetadata{
		Issuer:                iss.URL,
		AuthorizationEndpoint: iss.URL + oauthPathAuthorize,
		TokenEndpoint:         iss.URL + oauthPathToken,
		RegistrationEndpoint:  iss.URL + oauthPathRegister,
		ResponseTypes:         []string{oauthResponseCode},
		GrantTypes:            []string{oauthGrantCode, oauthGrantRefresh},
		ChallengeMethods:      []string{oauthChallengeS256},
		TokenAuthMethods:      []string{"none"},
		ScopesSupported:       connectorScopes(),
		ClientIDMetadata:      true,
		IssParameter:          true,
	}, nil
}

// OAuthChallenge —— the WWW-Authenticate value of a 401 from /mcp: where the resource metadata
// is. Before the claim there is no metadata to point at, so it is the bare scheme.
// The scope it names is everything a connector may hold: a client asks for exactly what the
// challenge names, and the owner narrows it on the consent page. Naming only "read" here made
// every hosted app a read-only connection (v0.1.218).
func OAuthChallenge(ctx context.Context, deps OAuthDeps) string {
	iss, err := loadIssuer(ctx, deps)
	if err != nil {
		return "Bearer"
	}
	return `Bearer resource_metadata="` + iss.URL + oauthPathResource + `", scope="` +
		strings.Join(connectorScopes(), " ") + `"`
}

// randomOAuthSecret —— prefix + 32 random bytes, URL-safe.
func randomOAuthSecret(prefix string) (string, error) {
	buf := make([]byte, oauthRandomBytes)
	if _, err := rand.Read(buf); err != nil {
		return "", fmt.Errorf("oauth: random: %w", err)
	}
	return prefix + base64.RawURLEncoding.EncodeToString(buf), nil
}

// hashOAuthSecret —— what is stored in place of a token or a code.
func hashOAuthSecret(secret string) string {
	sum := sha256.Sum256([]byte(secret))
	return hex.EncodeToString(sum[:])
}
