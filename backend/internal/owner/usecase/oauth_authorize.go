// oauth_authorize.go —— the authorization flow up to the one-time code
// (docs/design/mcp-oauth-connector.md, section 6).
//
// StartAuthorization checks the client and the redirect URI before anything is sent anywhere,
// then parks the request and sends the browser to the consent page. The owner's decision turns
// the parked request into a code (Allow) or an access_denied redirect (Deny). Every redirect back
// to the client carries `iss`.

package usecase

import (
	"context"
	"encoding/json"
	"fmt"
	"net/url"
	"slices"
	"strings"
	"time"

	"github.com/atmaxmoj/standmeet/internal/owner/entity"
)

const (
	oauthResponseCode  = "code"
	oauthChallengeS256 = "S256"
	oauthRequestTTL    = 10 * time.Minute
	oauthCodeTTL       = 60 * time.Second
	oauthRequestKey    = "oauth:req:"
	oauthCodeKey       = "oauth:code:"
	oauthConsentPath   = "/oauth/consent?request="
)

// AuthorizeParams —— the query of GET /oauth/authorize.
type AuthorizeParams struct {
	ResponseType        string
	ClientID            string
	RedirectURI         string
	CodeChallenge       string
	CodeChallengeMethod string
	State               string
	Scope               string
	Resource            string
}

// pendingAuth —— a validated authorization request, parked until the owner decides; after Allow,
// the same record (with the owner and the granted scopes) is what the code stands for.
type pendingAuth struct {
	OwnerID       string   `json:"owner_id,omitempty"`
	ClientID      string   `json:"client_id"`
	ClientName    string   `json:"client_name"`
	RedirectURI   string   `json:"redirect_uri"`
	State         string   `json:"state"`
	CodeChallenge string   `json:"code_challenge"`
	Resource      string   `json:"resource"`
	Scopes        []string `json:"scopes"`
}

// StartAuthorization validates an authorization request and returns where to send the browser:
// the consent page, or the client's redirect URI with an error. ErrOAuthClient means the client
// or the redirect URI was refused: the caller shows an error and must not redirect to that URI.
func StartAuthorization(
	ctx context.Context, deps OAuthDeps, p *AuthorizeParams,
) (string, error) {
	iss, err := loadIssuer(ctx, deps)
	if err != nil {
		return "", err
	}
	client, cerr := resolveClient(ctx, deps, p.ClientID)
	if cerr != nil {
		return "", cerr
	}
	if !redirectAllowed(client.RedirectURIs, p.RedirectURI) {
		return "", entity.ErrOAuthClient
	}
	if code := protocolError(p, iss); code != "" {
		return redirectBack(p.RedirectURI, iss, p.State, "error", code), nil
	}
	return parkRequest(ctx, deps, &pendingAuth{
		ClientID: client.ClientID, ClientName: client.Name, RedirectURI: p.RedirectURI,
		State: p.State, CodeChallenge: p.CodeChallenge, Resource: iss.resource(),
		Scopes: grantableScopes(p.Scope),
	})
}

// protocolError —— the OAuth error code for a request that names a good client but asks for
// something this server does not do; "" when the request is fine.
func protocolError(p *AuthorizeParams, iss oauthIssuer) string {
	checks := []struct {
		code string
		bad  bool
	}{
		{"unsupported_response_type", p.ResponseType != oauthResponseCode},
		{"invalid_request", p.CodeChallenge == "" || p.CodeChallengeMethod != oauthChallengeS256},
		{"invalid_target", !sameResource(p.Resource, iss.resource())},
	}
	for _, c := range checks {
		if c.bad {
			return c.code
		}
	}
	return ""
}

// sameResource —— the resource a client names is this instance's MCP URL (a trailing slash does
// not matter). A client that names none means this one.
func sameResource(asked, own string) bool {
	return asked == "" || strings.TrimRight(asked, "/") == own
}

// grantableScopes —— what a connector may be given out of what it asked for (design section 7):
// read and write only; a scope outside that is dropped, not an error. Nothing usable asked for
// means read.
func grantableScopes(scope string) []string {
	asked := strings.Fields(scope)
	out := make([]string, 0, len(asked))
	for _, s := range connectorScopes() {
		if slices.Contains(asked, s) {
			out = append(out, s)
		}
	}
	if len(out) == 0 {
		return connectorScopes()[:1]
	}
	return out
}

func parkRequest(ctx context.Context, deps OAuthDeps, req *pendingAuth) (string, error) {
	id, err := randomOAuthSecret("")
	if err != nil {
		return "", err
	}
	if perr := stashJSON(ctx, deps, oauthRequestKey+id, req, oauthRequestTTL); perr != nil {
		return "", perr
	}
	return oauthConsentPath + id, nil
}

func stashJSON(
	ctx context.Context, deps OAuthDeps, key string, v *pendingAuth, ttl time.Duration,
) error {
	raw, err := json.Marshal(v)
	if err != nil {
		return fmt.Errorf("oauth: encode: %w", err)
	}
	if perr := deps.Stash.Put(ctx, key, string(raw), ttl); perr != nil {
		return fmt.Errorf("oauth: stash: %w", perr)
	}
	return nil
}

// decodePending —— a stashed record; ErrOAuthRequestGone (from the stash) when the key held
// nothing.
func decodePending(raw string, err error) (pendingAuth, error) {
	var p pendingAuth
	if err != nil {
		return p, fmt.Errorf("oauth: stash: %w", err)
	}
	if jerr := json.Unmarshal([]byte(raw), &p); jerr != nil {
		return p, fmt.Errorf("oauth: decode: %w", jerr)
	}
	return p, nil
}

// redirectBack —— the client's redirect URI with one result parameter (code or error), the
// client's state, and iss.
func redirectBack(redirectURI string, iss oauthIssuer, state, key, value string) string {
	u, err := url.Parse(redirectURI)
	if err != nil {
		return redirectURI
	}
	q := u.Query()
	q.Set(key, value)
	q.Set("iss", iss.URL)
	if state != "" {
		q.Set("state", state)
	}
	u.RawQuery = q.Encode()
	return u.String()
}

// ConsentRequest —— what the consent page shows: who is asking, where the browser will be sent,
// and for what.
type ConsentRequest struct {
	ClientName   string   `json:"client_name"`
	RedirectHost string   `json:"redirect_host"`
	Scopes       []string `json:"scopes"`
}

// ConsentView returns the parked request for the consent page.
func ConsentView(ctx context.Context, deps OAuthDeps, requestID string) (ConsentRequest, error) {
	req, err := decodePending(deps.Stash.Get(ctx, oauthRequestKey+requestID))
	if err != nil {
		return ConsentRequest{}, err
	}
	host := ""
	if u, perr := url.Parse(req.RedirectURI); perr == nil {
		host = u.Host
	}
	return ConsentRequest{ClientName: req.ClientName, RedirectHost: host, Scopes: req.Scopes}, nil
}

// ConsentDecision —— the owner's answer on the consent page.
type ConsentDecision struct {
	RequestID string   `json:"request_id"`
	Scopes    []string `json:"scopes"`
	Allow     bool     `json:"allow"`
}

// DecideConsent consumes the parked request and returns where to send the browser: the client's
// redirect URI with a one-time code (Allow) or with access_denied (Deny).
func DecideConsent(
	ctx context.Context, deps OAuthDeps, ownerID string, d *ConsentDecision,
) (string, error) {
	iss, err := loadIssuer(ctx, deps)
	if err != nil {
		return "", err
	}
	req, rerr := decodePending(deps.Stash.Take(ctx, oauthRequestKey+d.RequestID))
	if rerr != nil {
		return "", rerr
	}
	if !d.Allow {
		return redirectBack(req.RedirectURI, iss, req.State, "error", "access_denied"), nil
	}
	req.OwnerID, req.Scopes = ownerID, narrowScopes(req.Scopes, d.Scopes)
	return issueCode(ctx, deps, iss, &req)
}

// issueCode —— the allowed request becomes a one-time code, and the browser goes back to the
// client with it.
func issueCode(
	ctx context.Context, deps OAuthDeps, iss oauthIssuer, req *pendingAuth,
) (string, error) {
	code, err := randomOAuthSecret("")
	if err != nil {
		return "", err
	}
	key := oauthCodeKey + hashOAuthSecret(code)
	if perr := stashJSON(ctx, deps, key, req, oauthCodeTTL); perr != nil {
		return "", perr
	}
	return redirectBack(req.RedirectURI, iss, req.State, oauthResponseCode, code), nil
}

// narrowScopes —— the owner may grant less than was asked (write lowered to read), never more.
// Choosing nothing usable keeps what was asked.
func narrowScopes(asked, chosen []string) []string {
	out := make([]string, 0, len(asked))
	for _, s := range asked {
		if slices.Contains(chosen, s) {
			out = append(out, s)
		}
	}
	if len(out) == 0 {
		return asked
	}
	return out
}
