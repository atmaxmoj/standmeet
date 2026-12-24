// Package mcphandle provides the MCP server used by the owner's AI client (the
// controller layer for the owner's self-service tools, living under
// internal/routes/ alongside admin/public/sys).
//
// Auth: a Sigv1-signed request from an owner keypair. Verification injects the
// ownerID and the key's scopes into ctx via HTTPContextFunc; the tool handler
// reads the owner from ctx, and scopes.go limits the key to its classes.
//
// Transport: mcp-go's streamable HTTP. The single /mcp/ endpoint handles
// both POST requests and optional SSE.
package mcphandle

import (
	"bytes"
	"context"
	"io"
	"log/slog"
	"net/http"
	"time"

	"github.com/mark3labs/mcp-go/server"

	"github.com/atmaxmoj/standmeet/internal/infra/clientaddr"
	fp "github.com/atmaxmoj/standmeet/internal/infra/facadeparity"
	owner "github.com/atmaxmoj/standmeet/internal/owner/facade"
	"github.com/atmaxmoj/standmeet/internal/plugin/registry"
	"github.com/atmaxmoj/standmeet/internal/routes/dispatcher"
)

type ctxKey struct{ name string }

var ctxKeyOwnerID = ctxKey{name: "mcpOwnerID"}

// Deps —— the business dependencies the MCP server needs. Owner tools come from
// the dispatcher's projection and the blocks, and registerTools only walks
// AgentSkills (reg.OwnerMCPBindings()), so the core server only needs:
//   - Keypairs: Sigv1 signature verification
//   - AgentSkills: the owner MCP facade's sole tool source (core caps + plugin
//     owner tools converge into a single endpoint)
type Deps struct {
	Keypairs owner.KeypairDeps
	// OAuth —— the second credential on this endpoint: a Bearer access token a hosted client got
	// through OAuth (docs/design/mcp-oauth-connector.md). It yields the same owner + scopes a
	// Sigv1 key does, so tools/list and the call guard work unchanged.
	OAuth       owner.OAuthDeps
	AgentSkills *registry.Registry
	// Dispatcher —— the outbound convergence point: every outbound-facing
	// block (domain ops / supplier blocks / registry blocks) is declared here,
	// and the MCP face is its projection (generated). See internal/routes/dispatcher.
	Dispatcher *dispatcher.Dispatcher
	Log        *slog.Logger
	// Version —— this instance's running version, reported in the MCP handshake so the owner's
	// client (and its agent) sees which build it's driving, and surfaced in the connect
	// instructions with a nudge to run instance.upgrade_check. Passed in from the composition
	// root (port.AppVersion); mcphandle must not reach into that layer itself.
	Version string
}

// ServerInstructions —— the guidance the connecting agent receives automatically in the MCP
// initialize response. An owner installs the client and their agent should then know, without
// being told, how to manage the corpus and to check it's on the latest version. Kept short and
// imperative on purpose (ASD-STE100): it competes for the agent's context on every session.
// Exported so it can be verified black-box.
func ServerInstructions(version string) string {
	return "StandMeet owner tools — curate the personal corpus that a visitor's AI answers from, " +
		"in the owner's voice.\n\n" +
		"Corpus model. One pipeline, three genres: raw → wiki → output.\n" +
		"- raw: rough, unedited thinking. Capture it freely with corpus.create (genre \"raw\").\n" +
		"- wiki: durable, refined ideas. A visitor's AI grounds its answers here — promote to " +
		"wiki only once an idea is stable.\n" +
		"- output: polished public artifacts.\n" +
		"Move an item one step along the pipeline with corpus.promote (the genre names the " +
		"SOURCE). Edit with corpus.update, remove with corpus.delete, read with corpus.list / " +
		"corpus.get, and find with corpus.search.\n\n" +
		"Best practices.\n" +
		"- Write raw first; promote deliberately. Prefer promote over re-creating — it keeps the " +
		"pipeline link.\n" +
		"- Keep each item single-topic; give sibling items distinct slugs.\n" +
		"- Before you write or edit a wiki entry, an output or a writing, call skills.list. " +
		"Read each skill whose description covers the work (skills.get).\n" +
		"- The instance checks each write against the owner's rules. A rejected write lists " +
		"each finding and how to fix it. To check a text and write nothing, call rules.check.\n" +
		"- Do not send a long text whole. To change one: corpus.outline or writings.outline, " +
		"then get_section, then patch with the parts that change. To write a long new one: " +
		"create it with its first part, then add each section with patch (insert_section).\n" +
		"- writings.* manage long-form published pieces; page.* manage the public page (pins, " +
		"handle, URL).\n" +
		"- microsite.* build hosted React pages. Before authoring one, call microsite.guide " +
		"— the design system, the SDK widgets, and how to show corpus inline.\n" +
		"- jobs.*, resume.* and applications.* run the job search. Before reading a posting, " +
		"tailoring a résumé, filling a form or preparing an interview, call workflow.guide " +
		"and read that workflow.\n\n" +
		"Version. This instance runs " + version + ". At the start of a session, call " +
		"instance.upgrade_check to see whether a newer StandMeet was released and whether this " +
		"instance can upgrade itself."
}

// New builds an http.Handler with the tools already mounted; the caller
// mounts it at the /mcp/* route.
//
// Two wrapping layers: authMiddleware (Sigv1 verification, on failure a 401
// returns immediately) → the mcp-go streamable HTTP server. authContextFunc
// has been replaced by the middleware (which verifies + sets ctx);
// HTTPContextFunc now only carries ownerID from the request ctx to the mcp
// ctx.
func New(deps *Deps) http.Handler {
	version := deps.Version
	if version == "" {
		version = "dev"
	}
	dangers := toolDangers{}
	mcpSrv := server.NewMCPServer(
		"standmeet",
		version,
		server.WithToolCapabilities(true),
		server.WithInstructions(ServerInstructions(version)),
		server.WithToolFilter(dangers.filter),
	)
	registerTools(mcpSrv, deps, dangers)

	httpSrv := server.NewStreamableHTTPServer(
		mcpSrv,
		server.WithHTTPContextFunc(propagateOwnerCtx),
		server.WithEndpointPath("/mcp"),
	)
	return authMiddleware(deps, httpSrv)
}

// authMiddleware does Sigv1 verification ahead of mcp-go: on failure it
// returns 401 immediately without entering mcp-go; on success it puts
// ownerID into the request ctx, and HTTPContextFunc then propagates it to
// the mcp ctx.
//
// Two credentials are recognized: `Authorization: Sigv1 keyId=X, ts=N,sig=base64` (a local
// program holding the owner's key) and `Authorization: Bearer <OAuth access token>` (a hosted
// client; docs/design/mcp-oauth-connector.md). The legacy Bearer PAT is gone (Phase C) and stays
// gone: a Bearer value is looked up as an OAuth token and nothing else.
//
// Every 401 carries WWW-Authenticate with the resource metadata URL: that header is how a hosted
// client finds out where to sign in.
func authMiddleware(deps *Deps, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		signed, berr := signedRequestOf(r)
		if berr != nil {
			unauthorized(deps, w, r, "unauthorized: unreadable request")
			return
		}
		key, err := owner.VerifyMCPCredential(r.Context(), deps.Keypairs, deps.OAuth, signed)
		if err != nil {
			unauthorized(deps, w, r, "unauthorized: sign in (OAuth) or sign the request (Sigv1)")
			return
		}
		ctx := context.WithValue(r.Context(), ctxKeyOwnerID, key.OwnerID)
		reach := fp.KeyReach{Scopes: key.Scopes, Tools: key.Tools}
		ctx = context.WithValue(ctx, ctxKeyScopes, reach)
		ctx = fp.WithClient(ctx, key.Client)
		extendMCPWriteDeadline(deps.Log, w)
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

// unauthorized —— the 401 of this endpoint, with the challenge that points at the metadata.
func unauthorized(deps *Deps, w http.ResponseWriter, r *http.Request, msg string) {
	w.Header().Set("WWW-Authenticate", owner.OAuthChallenge(r.Context(), deps.OAuth))
	http.Error(w, msg, http.StatusUnauthorized)
}

// signedRequestOf —— the request as the signature check sees it. The body is read once and put
// back, so the MCP handler downstream still reads it in full.
func signedRequestOf(r *http.Request) (*owner.SignedRequest, error) {
	body, err := owner.ReadSignedBody(r.Body)
	r.Body = io.NopCloser(bytes.NewReader(body))
	return &owner.SignedRequest{
		Header: r.Header.Get("Authorization"), Method: r.Method, Path: r.URL.RequestURI(),
		Body: body, ClientIP: clientIP(r), UserAgent: r.Header.Get("User-Agent"),
	}, err
}

// mcpWriteBudget — an owner MCP request can carry a long write: a full-vault
// obsidian.import rebuilds the corpus and, on a large vault, its DB writes run
// well past the server's 30s WriteTimeout, which would abort the response
// mid-stream (the client then sees a bare 500, or hangs). Like the admin
// import route (extendImportWriteDeadline) and the agent-turn stream, the owner
// /mcp path pushes the deadline out once the caller is authenticated. The
// endpoint is owner-only, so the longer budget is no DoS surface.
const mcpWriteBudget = 10 * time.Minute

// extendMCPWriteDeadline pushes this owner connection's write deadline out to
// mcpWriteBudget. A writer that doesn't support a deadline (httptest, etc.)
// just stays capped at the server WriteTimeout.
func extendMCPWriteDeadline(log *slog.Logger, w http.ResponseWriter) {
	rc := http.NewResponseController(w)
	if err := rc.SetWriteDeadline(time.Now().Add(mcpWriteBudget)); err != nil {
		log.Warn("mcp: extend write deadline unsupported (capped at server WriteTimeout)",
			"err", err)
	}
}

// clientIP — the caller's address as clientaddr decided it, recorded on the keypair as where it was
// last used (empty = unknown).
func clientIP(r *http.Request) string {
	return clientaddr.Of(r.Context())
}

// propagateOwnerCtx —— HTTPContextFunc: takes ownerID from the request ctx
// (already verified and put there by the middleware) and moves it to the
// mcp ctx (the tool handler reads it via OwnerIDFrom).
func propagateOwnerCtx(ctx context.Context, r *http.Request) context.Context {
	v, ok := r.Context().Value(ctxKeyOwnerID).(string)
	if !ok {
		return ctx
	}
	ctx = context.WithValue(ctx, ctxKeyScopes, reachFrom(r.Context()))
	ctx = fp.WithClient(ctx, fp.ClientFrom(r.Context()))
	return context.WithValue(ctx, ctxKeyOwnerID, v)
}

// OwnerIDFrom reads owner_id from ctx; used by tool handlers. An empty
// string means unauthenticated.
func OwnerIDFrom(ctx context.Context) string {
	v, ok := ctx.Value(ctxKeyOwnerID).(string)
	if !ok {
		return ""
	}
	return v
}

// registerTools registers every owner tool into mcpSrv. Two sources:
//   - registry.Registry —— blocks that are real on the block axis
//     (owner tools declared by plugins, etc.);
//   - dispatcher —— the outbound convergence point; the MCP face is its
//     projection (generated, see from_dispatcher.go).
func registerTools(mcpSrv *server.MCPServer, deps *Deps, dangers toolDangers) {
	registerBlocks(mcpSrv, deps.AgentSkills, dangers, deps.Log)
	registerDispatcherOps(mcpSrv, deps.Dispatcher, dangers, deps.Log)
}
