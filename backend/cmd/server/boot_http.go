// boot_http.go —— composition root's HTTP assembly (moved from internal/infra/server per the
// routes-not-imported/infra-not-domain layering). Wires each routes sub-package's Mount calls plus
// middleware shared across sub-routers (request id, slog request log, recovery). No business logic.

package main

import (
	"context"
	"log/slog"
	"net/http"
	"time"

	"github.com/atmaxmoj/standmeet/cmd/server/wire"

	"github.com/go-chi/chi/v5"
	chimw "github.com/go-chi/chi/v5/middleware"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"

	access "github.com/atmaxmoj/standmeet/internal/access/facade"
	conversation "github.com/atmaxmoj/standmeet/internal/conversation/facade"
	corpus "github.com/atmaxmoj/standmeet/internal/corpus/facade"
	"github.com/atmaxmoj/standmeet/internal/infra/clientaddr"
	authmw "github.com/atmaxmoj/standmeet/internal/infra/middleware"
	"github.com/atmaxmoj/standmeet/internal/infra/paritymanifest"
	"github.com/atmaxmoj/standmeet/internal/infra/session"
	marketplace "github.com/atmaxmoj/standmeet/internal/marketplace/facade"
	monitormw "github.com/atmaxmoj/standmeet/internal/monitor/mw"
	owner "github.com/atmaxmoj/standmeet/internal/owner/facade"
	pluginjobs "github.com/atmaxmoj/standmeet/internal/owner/jobs"
	"github.com/atmaxmoj/standmeet/internal/owner/jobs/jobsuc"
	adminroutes "github.com/atmaxmoj/standmeet/internal/routes/admin"
	"github.com/atmaxmoj/standmeet/internal/routes/dispatcher"
	"github.com/atmaxmoj/standmeet/internal/routes/mcphandle"
	"github.com/atmaxmoj/standmeet/internal/routes/pubapi"
	publicroutes "github.com/atmaxmoj/standmeet/internal/routes/public"
	sysroutes "github.com/atmaxmoj/standmeet/internal/routes/sys"
	security "github.com/atmaxmoj/standmeet/internal/security/facade"
)

// Deps holds the dependencies server assembly needs; the composition root (cmd/server) fills
// this in. AdminDeps is placed last so its bool fields don't waste space on trailing padding.
type Deps struct {
	DB    *pgxpool.Pool
	Redis *redis.Client
	Log   *slog.Logger
	// FaviconHandler —— GET /favicon.ico (built in buildServerDeps from the owner favicon + asset
	// repos + storage). nil in tests that don't wire it; then the route is simply not mounted.
	FaviconHandler http.HandlerFunc
	// CaptchaVerifier —— login captcha verifier, over the owner's live Turnstile setting.
	CaptchaVerifier security.Verifier
	// CaptchaEnabled —— whether the check is on right now (both halves of the owner's Turnstile
	// setting set); the captcha-escape for the #169 code guard.
	CaptchaEnabled       func() bool
	Public               publicroutes.Handlers
	PublicPage           publicroutes.PageHandlers
	PublicSEO            publicroutes.SEOHandlers
	PublicMicrosites     publicroutes.MicrositeHandlers
	PublicMicrositeStore publicroutes.MicrositeStoreHandlers
	// PublicMicrositePreview —— owner-panel preview tile. Public-side but **token-gated**:
	// must serve without an admin cookie (a sandboxed iframe's sub-resources carry none).
	PublicMicrositePreview publicroutes.MicrositePreviewHandlers
	PublicAccessRequests   publicroutes.AccessRequestsHandlers
	PublicPasswordReset    publicroutes.PasswordResetHandlers
	PublicWritings         publicroutes.WritingHandlers
	PublicPosts            publicroutes.PostsHandlers
	Builds                 sysroutes.BuilderDeps
	// AwaitBuild —— the admin preview long-poll's wait (owner.AwaitBuildSettled, closed over the
	// build-settle listener).
	AwaitBuild func(ctx context.Context, ownerID string, since int64, maxWait time.Duration) (
		int64, error)
	IM           sysroutes.IMDeps
	TLSAsk       sysroutes.TLSAskDeps
	PrintSession sysroutes.PrintSessionDeps
	DiagRegistry sysroutes.DiagRegistryDeps
	DiagSession  sysroutes.DiagSessionDeps
	DiagSandbox  sysroutes.DiagSandboxDeps
	DiagSupplier sysroutes.DiagSupplierDeps
	// PluginRegistry —— J.5: outbound plugins register their full admin REST hook set in one
	// shot. mountAdmin calls MountAllAdminRoutes inside the WithOwner+RequireCSRF group.
	JobsModule *pluginjobs.Plugin
	// BannedIPs —— banned-IP repo used by the public BanGuard (enforcement, not an owner cap).
	BannedIPs *security.BannedIPRepo
	// Monitor —— visitor-traffic recording. Mounted as ONE middleware on the public router;
	// no handler calls it and no domain imports it (docs/design/monitor.md §0).
	Monitor monitormw.Config
	// Dispatch —— the outbound convergence point. Admin-side blocks can only be wired
	// from here (route shapes are still hand-written as usual).
	Dispatch *dispatcher.Dispatcher
	// PubAPI —— the API-key facade (/api/pub/v1); api-key auth in its own middleware.
	PubAPI *pubapi.Handlers
	MCP    mcphandle.Deps
	Admin  AdminDeps
}

// AdminDeps packages up, on its own, the business deps the admin sub-router needs.
//
// Field order follows pointer width — enforced by govet fieldalignment — which is why the
// two pointer-free members sit at the end rather than beside what they belong to.
type AdminDeps struct {
	Corpus         corpus.Deps
	Conversations  conversation.ConversationsDeps
	Marketplace    marketplace.SearchDeps
	Keypairs       owner.KeypairDeps
	Claim          owner.ClaimDeps
	MCPServers     marketplace.MCPServersDeps
	Recovery       owner.RecoveryDeps
	AccessRequests access.RequestsDeps
	EmailChange    owner.EmailChangeDeps
	AIProvider     owner.AIProviderDeps
	Roles          access.RolesDeps
	Login          owner.LoginDeps
	Assets         corpus.AssetsDeps
	Skills         marketplace.SkillsDeps
	Blocks         adminroutes.BlockAdminDeps
	Owners         *owner.Repo
	VaultImports   owner.VaultImports // the import receipt and its vault.imported
	Drafts         *jobsuc.ResumeDraftRepo
	PublicURLAdmin owner.PublicURLDeps
	Writings       corpus.WritingsDeps
	WritingRefs    *corpus.WritingRefRepo
	SEO            *corpus.SEORepo
	Codes          *access.CodeRepo
	CodeDenials    *access.CodeDenialRepo
	Sessions       *session.OwnerSessionStore
	Refresh        *session.RefreshStore
	AccountAdmin   owner.AccountDeps
	Applications   *jobsuc.ApplicationRepo
	HandleAdmin    owner.HandleDeps
	BYOAI          owner.BYOAIDeps
	Ghosts         conversation.GhostDeps
	Prompts        owner.PromptsDeps
	Microsites     owner.MicrositeDeps
	SecureCookie   bool
}

// New returns a chi router with routes already mounted, ready to hand straight to http.Server.
// Pointer receiver avoids gocritic hugeParam.
func New(deps *Deps) http.Handler {
	// QUERY (RFC 10008) is outside chi's default method table; registering it is what keeps
	// r.Method("QUERY", ...) from panicking. Used by the read-only tools' dispatch route
	// (routes/public/chat.go). Must be called before routes are mounted.
	chi.RegisterMethod("QUERY")
	r := chi.NewRouter()
	r.Use(chimw.RequestID)
	r.Use(chimw.RealIP)
	// After RealIP: decide once whether the source address is actually the visitor's. With no
	// forwarded header, RemoteAddr stops at the app's own hop — treating that as the visitor's
	// would skew the IP column / bans / brute-force locks across the board. See clientaddr.
	r.Use(clientaddr.Middleware(deps.Log))
	r.Use(chimw.Recoverer)
	r.Use(requestLogger(deps.Log))

	mountInternal(r, deps)
	mountAdmin(r, deps)
	mountPublic(r, deps)
	mountRootSEO(r, deps)
	mountFavicon(r, deps)
	if deps.PubAPI != nil {
		deps.PubAPI.Mount(r)
	}
	// Two MCP faces, two planes: `/mcp` is the owner's own (Sigv1 signature verification),
	// `/mcp/visitor` is for **whoever holds a code** (Bearer, that code). Mount the visitor
	// one first: chi's Mount matches by prefix, so mounting `/mcp` first would swallow it too.
	r.Mount("/mcp/visitor",
		deps.Public.MountVisitorMCP(paritymanifest.APIRenderableTools()))
	r.Mount("/mcp", mcphandle.New(&deps.MCP))
	// The owner MCP client pulls its own updates from here (update_self), Sigv1-gated like /mcp.
	r.Handle("/api/mcp-package", mcphandle.NewPackageHandler(&deps.MCP))
	// OAuth on /mcp: discovery, registration, authorize, token — what a hosted client calls
	// before it has a credential (docs/design/mcp-oauth-connector.md).
	(&mcphandle.OAuthHandlers{Deps: deps.MCP.OAuth, Log: deps.Log}).Mount(r)
	assertDispatcherConformance(deps)
	return r
}

// assertDispatcherConformance —— once every face is mounted, checks each op's Reach against
// what each face actually projects. Any shortfall means **this process does not get to stay
// alive**: a face missing a block raises no request error, it just quietly doesn't
// exist, and that's only found once someone tries to use it, by when it's already live.
// Failing at startup is the only shape that catches it before it ships. This also replaces
// the old hand-written cross-reference table, which only got reconciled when someone ran
// the tests and remembered to update it.
func assertDispatcherConformance(deps *Deps) {
	if deps.Dispatch == nil {
		return // may be left unwired in tests
	}
	if report := deps.Dispatch.ConformReport(); report != "" {
		panic("dispatcher: a face does not match the outbound convergence point — " +
			"some block is not projected onto a face it is owed on:\n" + report)
	}
}

func mountInternal(r chi.Router, deps *Deps) {
	r.Route("/internal", func(r chi.Router) {
		sysroutes.Mount(r, sysroutes.Deps{DB: deps.DB, Redis: deps.Redis, Log: deps.Log})
		sysroutes.MountBuilds(r, deps.Builds)
		sysroutes.MountIM(r, deps.IM)
		sysroutes.MountTLSAsk(r, deps.TLSAsk)
		sysroutes.MountPrintSession(r, deps.PrintSession)
		sysroutes.MountDiagRegistry(r, deps.DiagRegistry)
		sysroutes.MountDiagSandbox(r, deps.DiagSandbox)
		sysroutes.MountDiagSession(r, deps.DiagSession)
	})
}

func mountAdmin(r chi.Router, deps *Deps) {
	r.Route("/api/admin", func(r chi.Router) {
		adminH := buildAdminHandlers(deps)
		mustBeWired(adminH)
		adminH.MountUnauthed(r, authmw.LoginGuard(
			deps.Redis, deps.CaptchaVerifier, deps.CaptchaEnabled,
		))
		r.Group(func(r chi.Router) {
			r.Use(authmw.WithOwner(deps.Admin.Sessions))
			r.Use(authmw.RequireCSRF)
			adminH.MountAuthed(r, authmw.CredentialGuard(deps.Redis))
			// Supplier diag (owner-authed; only reachable with a session cookie
			// scoped to path=/api/admin).
			// #147 sandbox admin panel (owner-authed; reuses the diag handler,
			// path /api/admin/sandbox/*).
			// Block diag: hit one block directly by id, bypassing the active seam
			// slot, so the owner can prove the binding they just uploaded works
			// before any visitor depends on it.
			sysroutes.MountDiagSupplier(r, deps.DiagSupplier)
			sysroutes.MountAdminSandbox(r, deps.DiagSandbox)
			deps.JobsModule.MountAdminRoutes(r)
		})
	})
}

// mustBeWired —— if assembly missed wiring a dep, refuse to start. The cost of a
// missed field isn't "one fewer feature" — it's a nil repo on that path, a nil-pointer
// panic on the first request, and the owner seeing a completely unrelated explanation
// on screen (see internal/infra/depcheck).
func mustBeWired(h *adminroutes.Handlers) {
	if err := h.AssertDepsWired(); err != nil {
		panic(err)
	}
}

// obsidianDeps —— the vault-sync handler's wiring, lifted out of buildAdminHandlers.
//
// Extracted for length, not for structure: that builder is one literal that grows by a line every
// time a section is added, and it crossed the function-length gate on a rebase where two branches
// had each added one. Its own function is the cheapest place to put the widest block back.
func obsidianDeps(deps *Deps) adminroutes.ObsidianDeps {
	return adminroutes.ObsidianDeps{
		Writings: deps.Admin.Writings.Writings,
		Assets:   deps.Admin.Assets.Repo,
		Storage:  deps.Admin.Assets.Storage,
		Corpus:   deps.Admin.Corpus, // sync face: VaultSync + Raw + WikiRefs all live here
		CSS:      deps.Admin.Owners, // .obsidian/snippets harvest → owner CSS
		WritingsTx: corpus.WritingsTxDeps{
			Writings: deps.Admin.Writings.Writings, WritingRefs: deps.Admin.WritingRefs,
			Assets: deps.Admin.Assets,
		},
		// Same owners repo: it's already where CSS lands, so the import receipt
		// (UX-62) hangs off owner too — one instance has exactly one vault.
		ImportReceipt: deps.Admin.VaultImports,
		Log:           deps.Log,
	}
}

func buildAdminHandlers(deps *Deps) *adminroutes.Handlers {
	return &adminroutes.Handlers{
		Claim: deps.Admin.Claim,
		Auth: adminroutes.AuthDeps{
			Login: deps.Admin.Login, Sessions: deps.Admin.Sessions, Refresh: deps.Admin.Refresh,
		},
		KeypairsAdmin: adminroutes.KeypairsAdminDeps{Face: wire.AdminFace(deps.Dispatch)},
		OAuthAdmin:    adminroutes.OAuthAdminDeps{Face: wire.AdminFace(deps.Dispatch)},
		Corpus:        adminroutes.CorpusDeps{Face: wire.AdminFace(deps.Dispatch)},
		CodesAdmin:    adminroutes.CodesDeps{Face: wire.AdminFace(deps.Dispatch)},
		// APIKeysAdmin —— outbound-key panel (F-K-1). Same AdminFace gates it by an op's reach;
		// those ops now declare OwnerRead/OwnerAction on both owner faces, no longer mcp-only.
		APIKeysAdmin:   adminroutes.APIKeysAdminDeps{Face: wire.AdminFace(deps.Dispatch)},
		SEOAdmin:       adminroutes.SEOAdminDeps{Face: wire.AdminFace(deps.Dispatch)},
		Conversations:  adminroutes.ConversationsDeps{Face: wire.AdminFace(deps.Dispatch)},
		BYOAI:          adminroutes.BYOAIDeps{Face: wire.AdminFace(deps.Dispatch)},
		Domains:        adminroutes.DomainsDeps{Face: wire.AdminFace(deps.Dispatch)},
		AccessRequests: adminroutes.AccessRequestsDeps{Face: wire.AdminFace(deps.Dispatch)},
		HandleAdmin:    adminroutes.HandleDeps{Face: wire.AdminFace(deps.Dispatch)},
		PublicURLAdmin: adminroutes.PublicURLDeps{Face: wire.AdminFace(deps.Dispatch)},
		AccountAdmin:   adminroutes.AccountDeps{Face: wire.AdminFace(deps.Dispatch)},
		Recovery:       deps.Admin.Recovery,
		EmailChange:    deps.Admin.EmailChange, // see depcheck for the cost of missing it
		// Homepage is NOT materialized at claim now: an unedited instance serves DefaultHome
		// via the visitor fallback (current code), so no stored starter freezes (Q1). nil = skip.
		SeedPlugins:     deps.JobsModule.SeedOwner,
		InstallHomepage: nil,
		AIProviderAdmin: adminroutes.AIProviderDeps{Face: wire.AdminFace(deps.Dispatch)},
		ProvidersAdmin:  adminroutes.ProvidersAdminDeps{Face: wire.AdminFace(deps.Dispatch)},
		MicrositesAdmin: adminroutes.MicrositesDeps{
			Face: wire.AdminFace(deps.Dispatch), AwaitBuild: deps.AwaitBuild,
		},
		// Preview goes through the domain, not the dispatcher: it hands back **file bytes**, and
		// the convergence path is JSON ops. Same reasoning as the public-side /p/{slug}.
		SkillsAdmin:      adminroutes.SkillsAdminDeps{Face: wire.AdminFace(deps.Dispatch)},
		PromptsAdmin:     adminroutes.PromptsAdminDeps{Face: wire.AdminFace(deps.Dispatch)},
		RolesAdmin:       adminroutes.RolesAdminDeps{Face: wire.AdminFace(deps.Dispatch)},
		MCPServersAdmin:  adminroutes.MCPServersAdminDeps{Face: wire.AdminFace(deps.Dispatch)},
		WritingsAdmin:    adminroutes.WritingsAdminDeps{Face: wire.AdminFace(deps.Dispatch)},
		Obsidian:         obsidianDeps(deps),
		MarketplaceAdmin: adminroutes.MarketplaceAdminDeps{Face: wire.AdminFace(deps.Dispatch)},
		// One block screen where there were three: the supplier panel, the
		// block panel and the per-block config route were three views of
		// what the owner calls "my plugins".
		BlocksAdmin:     deps.Admin.Blocks,
		IPBansAdmin:     adminroutes.IPBansAdminDeps{Face: wire.AdminFace(deps.Dispatch)},
		MonitorAdmin:    adminroutes.MonitorAdminDeps{Face: wire.AdminFace(deps.Dispatch)},
		InstanceAdmin:   adminroutes.InstanceAdminDeps{Face: wire.AdminFace(deps.Dispatch)},
		AppearanceAdmin: adminroutes.AppearanceAdminDeps{Face: wire.AdminFace(deps.Dispatch)},
		Log:             deps.Log,
		SecureCookie:    deps.Admin.SecureCookie,
	}
}
