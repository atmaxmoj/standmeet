// oauth_clients.go —— how a client becomes known (docs/design/mcp-oauth-connector.md, section 5):
// Dynamic Client Registration, or a Client ID Metadata Document. Both are open, so a known client
// has no power until the owner consents. Redirect URIs: exact match; HTTPS, or loopback with the
// port ignored.

package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"slices"
	"strings"

	"github.com/atmaxmoj/standmeet/internal/owner/entity"
)

// ErrOAuthRedirectInvalid —— a redirect URI that is not HTTPS and not loopback.
var ErrOAuthRedirectInvalid = errors.New("oauth: redirect URI must be https or loopback")

const (
	oauthMaxRedirectURIs = 10
	oauthMaxClientName   = 100
	oauthDefaultClient   = "MCP client"
	schemeHTTPS          = "https"
	schemeHTTP           = "http"
)

// RegisterClientInput —— the body of POST /oauth/register (RFC 7591).
type RegisterClientInput struct {
	ClientName   string   `json:"client_name"`
	RedirectURIs []string `json:"redirect_uris"`
}

// RegisterOAuthClient stores a self-registered client and returns it with its new client_id.
func RegisterOAuthClient(
	ctx context.Context, deps OAuthDeps, in *RegisterClientInput,
) (entity.OAuthClient, error) {
	iss, err := loadIssuer(ctx, deps)
	if err != nil {
		return entity.OAuthClient{}, err
	}
	if !validRedirectList(in.RedirectURIs) {
		return entity.OAuthClient{}, ErrOAuthRedirectInvalid
	}
	id, rerr := randomOAuthSecret("dcr_")
	if rerr != nil {
		return entity.OAuthClient{}, rerr
	}
	client := entity.OAuthClient{
		ClientID: id, Name: clientNameOf(in.ClientName), RedirectURIs: in.RedirectURIs,
	}
	cerr := deps.Repo.CreateClient(ctx, iss.OwnerID, &client)
	return client, cerr
}

func clientNameOf(raw string) string {
	name := strings.TrimSpace(raw)
	if name == "" {
		return oauthDefaultClient
	}
	if r := []rune(name); len(r) > oauthMaxClientName {
		return string(r[:oauthMaxClientName])
	}
	return name
}

func validRedirectList(uris []string) bool {
	if len(uris) == 0 || len(uris) > oauthMaxRedirectURIs {
		return false
	}
	return !slices.ContainsFunc(uris, func(u string) bool { return !validRedirectURI(u) })
}

// validRedirectURI —— HTTPS with a host, or HTTP on loopback; never a fragment.
func validRedirectURI(raw string) bool {
	u, err := url.Parse(raw)
	if err != nil || u.Host == "" || u.Fragment != "" {
		return false
	}
	return u.Scheme == schemeHTTPS || isLoopbackHTTP(u)
}

func isLoopbackHTTP(u *url.URL) bool {
	return u.Scheme == schemeHTTP && isLoopbackHost(u.Hostname())
}

func isLoopbackHost(host string) bool {
	return host == "localhost" || host == "127.0.0.1" || host == "::1"
}

// redirectAllowed —— got is one of the client's redirect URIs.
func redirectAllowed(registered []string, got string) bool {
	return slices.ContainsFunc(registered, func(reg string) bool {
		return sameRedirect(reg, got)
	})
}

// sameRedirect —— exact match, or the same loopback URI on another port (a local client listens
// on a port it picks at run time).
func sameRedirect(reg, got string) bool {
	if reg == got {
		return true
	}
	r, rerr := url.Parse(reg)
	g, gerr := url.Parse(got)
	if rerr != nil || gerr != nil {
		return false
	}
	return isLoopbackHTTP(r) && withoutPort(r) == withoutPort(g)
}

// withoutPort —— a URL with its port dropped: what two loopback redirect URIs must share.
func withoutPort(u *url.URL) string {
	return u.Scheme + "://" + u.Hostname() + u.Path + "?" + u.RawQuery
}

// resolveClient —— the client behind a client_id: a metadata document when the id is a URL,
// a registered client otherwise. Every failure is ErrOAuthClient.
func resolveClient(
	ctx context.Context, deps OAuthDeps, clientID string,
) (entity.OAuthClient, error) {
	if !strings.Contains(clientID, "://") {
		return deps.Repo.GetClient(ctx, clientID)
	}
	client, err := fetchClientDocument(ctx, deps, clientID)
	if err != nil {
		deps.Log.Warn("oauth: client metadata document refused", "client_id", clientID, "err", err)
		return entity.OAuthClient{}, entity.ErrOAuthClient
	}
	return client, nil
}

// clientDocument —— the fields of a Client ID Metadata Document this instance reads.
type clientDocument struct {
	ClientID     string   `json:"client_id"`
	ClientName   string   `json:"client_name"`
	RedirectURIs []string `json:"redirect_uris"`
}

// fetchClientDocument —— fetch the document at the client_id URL and check it describes that
// same URL.
func fetchClientDocument(
	ctx context.Context, deps OAuthDeps, clientID string,
) (entity.OAuthClient, error) {
	if u, perr := url.Parse(clientID); perr != nil || strings.Trim(u.Path, "/") == "" {
		return entity.OAuthClient{}, errors.New("client_id URL needs a path")
	}
	body, err := deps.Fetch(ctx, clientID)
	if err != nil {
		return entity.OAuthClient{}, fmt.Errorf("fetch: %w", err)
	}
	var doc clientDocument
	if jerr := json.Unmarshal(body, &doc); jerr != nil {
		return entity.OAuthClient{}, fmt.Errorf("decode: %w", jerr)
	}
	return clientFromDocument(&doc, clientID)
}

func clientFromDocument(doc *clientDocument, clientID string) (entity.OAuthClient, error) {
	if doc.ClientID != clientID {
		return entity.OAuthClient{}, errors.New("document client_id differs from its URL")
	}
	if strings.TrimSpace(doc.ClientName) == "" || !validRedirectList(doc.RedirectURIs) {
		return entity.OAuthClient{}, errors.New("document needs client_name and redirect_uris")
	}
	return entity.OAuthClient{
		ClientID: clientID, Name: clientNameOf(doc.ClientName), RedirectURIs: doc.RedirectURIs,
	}, nil
}
