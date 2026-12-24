// oauth.go —— the OAuth protocol endpoints in front of the owner MCP endpoint
// (docs/design/mcp-oauth-connector.md, section 4): the two discovery documents, Dynamic Client
// Registration, the start of the authorization flow, and the token endpoint. They live in this
// package because they exist for /mcp: its 401 points here, and the token they issue is checked
// by authMiddleware.
//
// A hosted chat app calls these before it has any credential, so none of them needs a session.
// The owner's part of the flow (the consent page's read and decision, the grants list) is on the
// admin face (routes/admin/oauth.go), behind the owner session and CSRF.
//
// This face only maps the wire shapes the RFCs fix (query, form, redirect, error object) onto the
// owner domain's use cases; every rule is in internal/owner/usecase/oauth*.go.

package mcphandle

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"

	"github.com/go-chi/chi/v5"

	owner "github.com/atmaxmoj/standmeet/internal/owner/facade"
)

// OAuthHandlers —— the OAuth protocol endpoints.
type OAuthHandlers struct {
	Log  *slog.Logger
	Deps owner.OAuthDeps
}

// maxBodyBytes —— a registration or token request is a few hundred bytes.
const maxBodyBytes = 64 << 10

// Mount wires the endpoints at the root: their paths are fixed by the RFCs.
func (h *OAuthHandlers) Mount(r chi.Router) {
	r.Get("/.well-known/oauth-protected-resource", h.resourceMetadata())
	r.Get("/.well-known/oauth-protected-resource/mcp", h.resourceMetadata())
	r.Get("/.well-known/oauth-authorization-server", h.serverMetadata())
	// ponytail: registration is open (the specification requires it) and not rate-limited; a
	// registered client has no power until the owner consents. Add a per-IP limit if the table
	// is ever flooded.
	r.Post("/oauth/register", h.register())
	r.Get("/oauth/authorize", h.authorize())
	r.Post("/oauth/token", h.token())
}

func (h *OAuthHandlers) resourceMetadata() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		doc, err := owner.OAuthResourceMetadata(r.Context(), h.Deps)
		h.answer(w, http.StatusOK, doc, err)
	}
}

func (h *OAuthHandlers) serverMetadata() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		doc, err := owner.OAuthServerMetadata(r.Context(), h.Deps)
		h.answer(w, http.StatusOK, doc, err)
	}
}

// registered —— the RFC 7591 response: what was stored, and that the client is a public one.
type registered struct {
	ClientID        string   `json:"client_id"`
	ClientName      string   `json:"client_name"`
	TokenAuthMethod string   `json:"token_endpoint_auth_method"`
	RedirectURIs    []string `json:"redirect_uris"`
	GrantTypes      []string `json:"grant_types"`
	ResponseTypes   []string `json:"response_types"`
}

func (h *OAuthHandlers) register() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var in owner.OAuthRegisterClientInput
		body := http.MaxBytesReader(w, r.Body, maxBodyBytes)
		if err := json.NewDecoder(body).Decode(&in); err != nil {
			writeError(w, http.StatusBadRequest, "invalid_client_metadata")
			return
		}
		client, err := owner.RegisterOAuthClient(r.Context(), h.Deps, &in)
		h.answer(w, http.StatusCreated, registered{
			ClientID: client.ClientID, ClientName: client.Name,
			RedirectURIs: client.RedirectURIs, TokenAuthMethod: "none",
			GrantTypes:    []string{"authorization_code", "refresh_token"},
			ResponseTypes: []string{"code"},
		}, err)
	}
}

// authorize always answers with a redirect: to the consent page, to the client with an OAuth
// error, or — when the client or its redirect URI was refused — to the consent page's error
// view, never to the refused URI.
func (h *OAuthHandlers) authorize() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		to, err := owner.StartAuthorization(r.Context(), h.Deps, &owner.OAuthAuthorizeParams{
			ResponseType: q.Get("response_type"), ClientID: q.Get("client_id"),
			RedirectURI: q.Get("redirect_uri"), CodeChallenge: q.Get("code_challenge"),
			CodeChallengeMethod: q.Get("code_challenge_method"), State: q.Get("state"),
			Scope: q.Get("scope"), Resource: q.Get("resource"),
		})
		if err != nil {
			to = "/oauth/consent?error=" + h.failure(err).code
		}
		http.Redirect(w, r, to, http.StatusFound)
	}
}

func (h *OAuthHandlers) token() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		r.Body = http.MaxBytesReader(w, r.Body, maxBodyBytes)
		if err := r.ParseForm(); err != nil {
			writeError(w, http.StatusBadRequest, "invalid_request")
			return
		}
		f := r.PostForm
		res, err := owner.ExchangeOAuthToken(r.Context(), h.Deps, &owner.OAuthTokenRequest{
			GrantType: f.Get("grant_type"), Code: f.Get("code"),
			CodeVerifier: f.Get("code_verifier"), RedirectURI: f.Get("redirect_uri"),
			ClientID: f.Get("client_id"), RefreshToken: f.Get("refresh_token"),
			Resource: f.Get("resource"),
		})
		h.answer(w, http.StatusOK, res, err)
	}
}

// failure —— one use-case error as this face answers it.
type failure struct {
	err    error
	code   string
	status int
}

func failures() []failure {
	return []failure{
		{owner.ErrOAuthNotReady, "not_found", http.StatusNotFound},
		{owner.ErrOAuthRedirectInvalid, "invalid_redirect_uri", http.StatusBadRequest},
		{owner.ErrOAuthInvalidGrant, "invalid_grant", http.StatusBadRequest},
		{owner.ErrOAuthUnsupportedGrant, "unsupported_grant_type", http.StatusBadRequest},
		{owner.ErrOAuthClient, "invalid_client", http.StatusBadRequest},
	}
}

// failure maps an error to its OAuth error code and status; an error not in the table is this
// server's fault and is logged.
func (h *OAuthHandlers) failure(err error) failure {
	for _, f := range failures() {
		if errors.Is(err, f.err) {
			return f
		}
	}
	h.Log.Error("oauth endpoint failed", "err", err)
	return failure{err: err, code: "server_error", status: http.StatusInternalServerError}
}

// answer writes the JSON body, or the OAuth error object for err.
func (h *OAuthHandlers) answer(w http.ResponseWriter, status int, body any, err error) {
	if err != nil {
		f := h.failure(err)
		writeError(w, f.status, f.code)
		return
	}
	writeJSON(w, status, body)
}

func writeError(w http.ResponseWriter, status int, code string) {
	writeJSON(w, status, map[string]string{"error": code})
}

// writeJSON —— every response here may carry a credential or describe one: never cached.
func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(body); err != nil {
		slog.Default().Warn("oauth: write response", "err", err)
	}
}
