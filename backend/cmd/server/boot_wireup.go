// boot_wireup.go —— composition root's build*Deps helpers, split out to keep main.go ≤350
// lines (lint cap). Each function maps d *runtimeDeps to one sub-router's Deps struct.

package main

import (
	"context"
	"time"

	"github.com/atmaxmoj/standmeet/cmd/server/blockwire"
	"github.com/atmaxmoj/standmeet/cmd/server/deps"
	"github.com/atmaxmoj/standmeet/cmd/server/port"
	"github.com/atmaxmoj/standmeet/cmd/server/wire"
	"github.com/atmaxmoj/standmeet/internal/plugin/mount"

	access "github.com/atmaxmoj/standmeet/internal/access/facade"
	corpus "github.com/atmaxmoj/standmeet/internal/corpus/facade"
	adminroutes "github.com/atmaxmoj/standmeet/internal/routes/admin"
	"github.com/atmaxmoj/standmeet/internal/routes/blockload"

	conversation "github.com/atmaxmoj/standmeet/internal/conversation/facade"
	marketplace "github.com/atmaxmoj/standmeet/internal/marketplace/facade"
	owner "github.com/atmaxmoj/standmeet/internal/owner/facade"
	"github.com/atmaxmoj/standmeet/internal/routes/mcphandle"
	"github.com/atmaxmoj/standmeet/internal/routes/pubapi"
	publicroutes "github.com/atmaxmoj/standmeet/internal/routes/public"
	sysroutes "github.com/atmaxmoj/standmeet/internal/routes/sys"
)

// buildServerDeps —— assembles each sub-router's Deps block (function-length lint friendly).
func buildServerDeps(d *deps.Runtime) *Deps {
	return &Deps{
		DB:                     d.DB,
		Redis:                  d.RDB,
		Log:                    d.Log,
		Admin:                  buildAdminDeps(d),
		Public:                 buildPublicDeps(d),
		PubAPI:                 buildPubAPIDeps(d),
		PublicPage:             buildPublicPageDeps(d),
		PublicSEO:              buildPublicSEODeps(d),
		PublicMicrosites:       buildPublicMicrositeDeps(d),
		PublicMicrositeStore:   buildPublicMicrositeStoreDeps(d),
		PublicMicrositePreview: buildPublicMicrositePreviewDeps(d),
		PublicAccessRequests:   buildPublicAccessRequestsDeps(d),
		PublicPasswordReset:    buildPublicPasswordResetDeps(d),
		PublicPosts: publicroutes.PostsHandlers{
			Posts: d.Posts, Sessions: d.VisitorStore,
			Page: owner.PageDeps{Owners: d.OwnerRepo}, Log: d.Log,
		},
		PublicWritings: publicroutes.WritingHandlers{
			Writings: corpus.WritingsDeps{Writings: d.WritingRepo, Events: d.Recorder()},
			CrossLink: corpus.CrossLinkQueryDeps{
				Writings: d.WritingRepo, WritingRefs: d.WritingRefRepo,
			},
			Page:   owner.PageDeps{Owners: d.OwnerRepo},
			Assets: corpus.AssetsDeps{Repo: d.AssetRepo, Storage: d.StorageClient},
			Log:    d.Log,
		},
		Builds: sysroutes.BuilderDeps{
			Log: d.Log, Builds: d.MicrositeBuildRepo,
			Own: &owner.MicrositeRelease{
				Version: port.AppVersion(), Shell: port.MicrositeShell(),
			},
			Packages: blockwire.WrappedPackages(d),
			Settle: owner.BuildSettleDeps{
				Builds: d.MicrositeBuildRepo, Pages: d.MicrositeRepo, Events: d.Events.Recorder(),
			},
		},
		AwaitBuild:   awaitBuildSettled(d),
		IM:           sysroutes.IMDeps{Log: d.Log, Tokens: imTokensReader(d), Pair: imPairer(d)},
		TLSAsk:       sysroutes.TLSAskDeps{Log: d.Log, Domains: d.InstanceRepo},
		PrintSession: sysroutes.PrintSessionDeps{Log: d.Log, Store: d.PrintStore},
		DiagRegistry: sysroutes.DiagRegistryDeps{Registry: d.AgentSkills, Log: d.Log},
		DiagSession:  buildDiagSessionDeps(d),
		DiagSupplier: sysroutes.DiagSupplierDeps{
			Invoke:    diagSeamInvoke(d),
			AgentCall: diagAgentCall(d),
			Log:       d.Log,
		},
		DiagSandbox: sysroutes.DiagSandboxDeps{
			Workspaces: d.SandboxWorkspaces, Log: d.Log,
		},
		MCP:             buildMCPDeps(d),
		CaptchaVerifier: d.CaptchaVerifier,
		CaptchaEnabled:  d.CaptchaEnabled,
		JobsModule:      d.JobsModule,
		BannedIPs:       d.BannedIPRepo, Dispatch: d.Dispatch,
		Monitor:        buildMonitor(d),
		FaviconHandler: buildFaviconHandler(d),
	}
}

// (The one-off boot maintenance step is gone: purging old inference_usage rows is now a
// periodic job the stats domain declares, same as every other periodic job (see
// wire/periodic.go). Periodic jobs run once at start (River RunOnStart), so it still happens
// then too.)

func buildAdminDeps(d *deps.Runtime) AdminDeps {
	return AdminDeps{
		Claim: owner.ClaimDeps{
			Instance: d.InstanceRepo, Skills: d.SkillRepo,
			Prompts: d.PromptRepo, Roles: d.RoleRepo,
			AgentSkills: port.SkillHandover(d),
		},
		Login: owner.LoginDeps{
			Owners: d.OwnerRepo, Sessions: d.SessionStore, Events: d.Recorder(),
		},
		Keypairs: port.KeypairDeps(d),
		Corpus: corpus.Deps{
			Raw: d.RawRepo, Wiki: d.WikiRepo, Output: d.OutputRepo, NoteRefs: d.NoteRefRepo,
			Subjectivity: d.SubjectivityRepo, VaultSync: d.VaultSyncRepo,
			IndexReceipt: d.IndexReceipt,
		},
		Conversations: conversation.ConversationsDeps{
			Chats: d.ChatRepo, Wiki: d.WikiRepo, Writing: d.WritingRepo, Output: d.OutputRepo,
			Subjectivity: corpus.NewSubjectivityCiteResolver(d.SubjectivityRepo),
		},
		Ghosts: conversation.GhostDeps{Repo: d.GhostRepo, Events: d.Recorder()},
		BYOAI:  owner.BYOAIDeps{Owners: d.OwnerRepo},
		AccessRequests: access.RequestsDeps{
			Repo:   d.AccessRequestRepo,
			Owners: port.NewSoleOwnerLookup(d),
			Pool:   d.DB, Events: d.Recorder(),
		},
		HandleAdmin:    owner.HandleDeps{Owners: d.OwnerRepo},
		PublicURLAdmin: owner.PublicURLDeps{Owners: d.OwnerRepo},
		AccountAdmin:   owner.AccountDeps{Owners: d.OwnerRepo},
		Recovery:       port.RecoveryDeps(d),
		EmailChange:    port.EmailChangeDeps(d),
		AIProvider: owner.AIProviderDeps{
			Owners: d.OwnerRepo, Providers: port.InferenceProviders{},
		},
		Blocks: blocksAdminDeps(d),
		Microsites: owner.MicrositeDeps{
			Pages: d.MicrositeRepo, Builds: d.MicrositeBuildRepo, Events: d.Recorder,
		},
		Skills:  marketplace.SkillsDeps{Skills: d.SkillRepo, Codes: d.CodeRepo},
		Prompts: owner.PromptsDeps{Prompts: d.PromptRepo},
		Roles: access.RolesDeps{
			Roles: d.RoleRepo,
			Refs:  port.NewRoleRefValidator(d),
		},
		// Prober: owner actively asking a server "do you answer?" Implemented at the
		// root (mcp_probe.go), mounted on Runtime (F-D-8) so convergence reuses this instance.
		MCPServers: marketplace.MCPServersDeps{
			Servers: d.MCPServerRepo, Codes: d.CodeRepo, Prober: d.MCPProber,
		},
		Assets:       corpus.AssetsDeps{Repo: d.AssetRepo, Storage: d.StorageClient},
		Writings:     corpus.WritingsDeps{Writings: d.WritingRepo, Events: d.Recorder()},
		WritingRefs:  d.WritingRefRepo,
		SEO:          d.SEORepo,
		Codes:        d.CodeRepo,
		CodeDenials:  d.CodeDenialRepo,
		Owners:       d.OwnerRepo,
		VaultImports: owner.VaultImports{Owners: d.OwnerRepo, Events: d.Recorder()},
		Drafts:       d.ResumeDraftRepo,
		Applications: d.ApplicationRepo,
		Marketplace:  marketplace.SearchDeps{Client: d.MarketplaceClient},
		Sessions:     d.SessionStore,
		Refresh:      d.RefreshStore,
		SecureCookie: d.SecureCookie,
	}
}

// buildDiagSessionDeps —— deps for /internal/diag/session. Each block's own closure
// holds its deps; this struct only carries the session store + registry.
func buildDiagSessionDeps(d *deps.Runtime) sysroutes.DiagSessionDeps {
	return sysroutes.DiagSessionDeps{
		Sessions: d.VisitorStore,
		Registry: d.AgentSkills,
		// Same source as owner.meta: persona name must match what went out (UX-66).
		Owners: d.OwnerRepo,
		Log:    d.Log,
	}
}

// registerAgentSkills —— registers every visitor- and owner-side builtin block into
// d.agentSkills. Shares repo references with build*Deps; called once during run(), and
// the block closures hold these deps unchanged for the rest of the server's run.
func registerAgentSkills(ctx context.Context, d *deps.Runtime) {
	// The native-key issuer feeds mount: each sandboxed reach-back block gets a per-mount key in
	// its env, resolved back at the socket dispatch (rule 4). Injected before any block mounts.
	mount.SetNativeKeyIssuer(d.NativeKeys)
	// The seam-name dependency registry is built and set in one place: the ext-mcp
	// dep-grant gate (a tool's _meta.requires passes on grant+connected) and
	// registerDiscoveredPlugins's Requires check share this same instance.
	depReg := blockwire.DepRegistry(ctx, d)
	d.AgentSkills.SetDepRegistry(depReg)
	// Also mounted on Runtime: outbound convergence assembles before this, and the
	// marketplace-search path only fetches it when actually invoked.
	d.DepRegistry = depReg
	skills := buildVisitorSkillsDeps(d)
	skills.DepConnected = depReg
	blockload.RegisterVisitorSkills(d.AgentSkills, &skills, d.ChatRepo)
	// Inbound convergence point: each block orders by name from its own manifest,
	// dispatched here. Replaces four hand-written gateways (summarize / booker /
	// mail-sender / retrieval), each of which stood up its own socket and verbs.
	wire.HostDesk(ctx, d, &skills)
	wire.SearchIndex(ctx, d)
	// Builtin roles must be backfilled for pre-existing owners too: the new `invited`
	// role is the default profile for issuing codes, so an old instance missing it can't.
	wire.BuiltinRoles(ctx, d)
	// Supplier credentials still in the retired block_connections column move into credmgr once
	// (a no-op after). Block storage is provisioned by now. A failure leaves the rest of the rows
	// untouched for the next boot; it never blocks startup.
	if merr := d.Credentials.MigrateLegacyCredentials(ctx); merr != nil {
		d.Log.Error("move legacy supplier credentials into credmgr", "err", merr)
	}
	// Gated by what a block declares it calls (host_ops: corpus_*), not by its id — the
	// composition root does not hold a list of which blocks ship.
	hooks := blockwire.CorpusScopeHooks(blockload.CorpusScopeVisible)
	// The usage gate mounts per each block's Quota declaration (gate and
	// remaining-balance figure share one count).
	blockwire.BlockQuotaHooks(d, hooks)
	// The dial-error hook this installs records WHY a block vanished, on a context detached
	// from whichever assembly was running. See blockwire.recordBlockFailure.
	blockwire.RegisterDiscoveredPlugins(ctx, d, depReg, hooks)
	blockwire.BlockEnableGate(d)
	// The other gate, and the one that answers first: a code carrying a bundle is
	// granted the bundle's contents, read live at every assembly.
	blockwire.BundleGate(d)
	// Blocks the owner installed come back after a restart, through the same mount as
	// the paste that first installed them. A block that worked until the process died
	// is worse than one that never worked: the owner has no reason to look.
	restoreOwnerBlocks(ctx, d)
	// Bundled skills (the interview loop) ship with releases, so an already-claimed instance
	// gaining the feature through an upgrade must get them too — claim only covers fresh ones.
	port.SeedBundledSkills(ctx, d)
	// Prime each externalized block's shared spec + UI cache now that every block (builtin,
	// deploy-declared, owner-installed) is registered — BEFORE the server serves (this runs at
	// boot, ahead of ListenAndServe). The fibers are process-lifetime singletons, so this one warm
	// per block serves every later visitor session: assembly then returns full tool_specs (with the
	// ui:// card HTML) with no dial, and no session — not even the first — pays the ~2s node
	// cold-start or misses a tool/card on turn one. Blocks concurrently, bounded so a block that
	// can't warm in time is left to the cold self-heal path rather than holding boot open. The boot
	// delay (server not serving visitors yet) sits well inside the healthcheck's start budget.
	warmCtx, cancelWarm := context.WithTimeout(ctx, 20*time.Second)
	d.AgentSkills.WarmVisitorBlocks(warmCtx)
	cancelWarm()
}

// buildVisitorSkillsDeps —— #131: raw block registration needs, drawn from here by
// RegisterVisitorSkills. Only used by registerAgentSkills, never enters Handlers.
func buildVisitorSkillsDeps(d *deps.Runtime) conversation.VisitorSkillsDeps {
	return conversation.VisitorSkillsDeps{
		Wiki: d.WikiRepo, Output: d.OutputRepo, Writings: d.WritingRepo,
		Skills:             d.SkillRepo,
		Sandbox:            d.SandboxRunner,
		MCPServers:         &dialableMCPServers{repo: d.MCPServerRepo},
		Reports:            d.ChatReportRepo,
		Resolver:           d.ProviderResolver,
		AgentToolSuppliers: blockwire.NewAgentToolSuppliers(d),
		Resumes:            port.ResumesByCode(d),
		Homework:           port.HomeworkByCode(d),
	}
}

// apiKeyDefaultRPM —— instance default rate ceiling for API keys (per-key rate_limit_rpm wins).
const apiKeyDefaultRPM = 120

// newVisitorSessionDeps —— role-snapshot bundle shared by visitor routes + API-key facade.
func newVisitorSessionDeps(d *deps.Runtime) conversation.VisitorSessionDeps {
	refs := corpus.NewRefResolver(wire.CorpusIndexDeps(d))
	return conversation.VisitorSessionDeps{
		Codes: d.CodeRepo, Chats: d.ChatRepo,
		Owners: d.OwnerRepo, Skills: d.SkillRepo,
		FeatureModels: d.OwnerRepo,
		Roles:         d.RoleRepo, Prompts: d.PromptRepo,
		Sessions:    d.VisitorStore,
		Wiki:        d.WikiRepo,
		Writing:     d.WritingRepo,
		Output:      d.OutputRepo,
		AgentSkills: d.AgentSkills,
		CodeDenials: d.CodeDenialRepo,
		// Freezing the role snapshot reads each block's config for this role, in the domain.
		RoleBlockConfig: blockwire.RoleBlockConfig(d),
		// Fuel gauge (#7): tank in the owner domain, usage in stats — asks "how much is left".
		Gas: port.OwnerGas{Providers: owner.ProvidersUseDeps{
			Owners: d.OwnerRepo, Spend: d.InferenceUsageRepo, Events: d.Recorder(),
		}},
		// Freeze sessions with no provider onto the owner's default one — otherwise spend
		// by anonymous/public sessions is invisible to gas accounting and gates (pentest
		// 2026-09-01). Same Providers dependency and adapter as Gas.
		ProviderDefault: port.OwnerGas{Providers: owner.ProvidersUseDeps{
			Owners: d.OwnerRepo, Spend: d.InferenceUsageRepo, Events: d.Recorder(),
		}},
		// When freezing waypoints, asks "does this evidence_ref resolve to a real note?"
		// (F-A-26). Same IndexDeps as the sandbox's corpus reads — reachable = readable.
		CorpusRefs: refs,
		// The role's named fact notes, in every turn's instruction — read the same way.
		ProfileNotes: refs,
		Events:       d.Recorder(),
	}
}

// buildPubAPIDeps —— API-key facade handlers; reuses visitor assembly + role-snapshot code.
func buildPubAPIDeps(d *deps.Runtime) *pubapi.Handlers {
	vs := newVisitorSessionDeps(d)
	return pubapi.New(&pubapi.Deps{
		Keys:        d.APIKeyRepo,
		Visitor:     &vs,
		AgentSkills: d.AgentSkills,
		Redis:       d.RDB,
		Log:         d.Log,
		DefaultRPM:  apiKeyDefaultRPM,
	})
}

// restoreOwnerBlocks — re-mount this instance's installed blocks at startup.
//
// Silent when the instance is not claimed yet, which is the ordinary state of a fresh
// deployment: there is no owner, so there is nothing installed, and logging an error for
// it would put a red line in every first boot.
func restoreOwnerBlocks(ctx context.Context, d *deps.Runtime) {
	ownerID, err := port.NewSoleOwnerLookup(d).SoleOwnerID(ctx)
	if err != nil || ownerID == "" {
		return
	}
	blockwire.RestoreInstalledBlocks(ctx, d, ownerID)
	// After the restore: an installed storing block has its store only once it is mounted.
	blockwire.MigrateLegacyFiberRows(ctx, d, ownerID)
}

// blocksAdminDeps — the owner's plugin screen. Every op goes through the outbound
// convergence point; Svc is only for the browser-specific legs that never had an op
// (the OAuth redirect pair, the plaintext credential form).
func blocksAdminDeps(d *deps.Runtime) adminroutes.BlockAdminDeps {
	return adminroutes.BlockAdminDeps{
		Svc: blockwire.NewService(d), Face: wire.AdminFace(d.Dispatch),
	}
}

func buildMCPDeps(d *deps.Runtime) mcphandle.Deps {
	// Tools: the block registry + dispatcher (outbound convergence; MCP is one
	// projection). Never overlap: the former ships with plugins, the latter with domains.
	return mcphandle.Deps{
		AgentSkills: d.AgentSkills,
		Dispatcher:  d.Dispatch,
		Keypairs:    port.KeypairDeps(d),
		OAuth:       port.OAuthDeps(d),
		Version:     port.AppVersion(),
		Log:         d.Log,
	}
}
