// dispatcher.go — builds the outbound convergence point: every action this instance can take
// outward converges here.
//
// This list is the complete set of "what this instance can do outward" — it is a deliverable,
// not scaffolding.
//
// This file only does **assembly**: it wraps the running repos into each domain's deps struct
// and hands them to the dispatcher; the dispatcher pulls the operations each domain's facade
// declares itself. No "how this counts" logic should appear here — that lives in the domain.
//
// The remaining lines inside dispatcher.New(append(resources, ...)) are the **old shape**:
// declaration and implementation are spread across the dispatcher and here, one wire_disp_*.go
// per resource. They are being moved back into their domains one by one; each one moved removes
// a line from here.
//
// Decorators (auth/quota/audit/dangerous-op) are all mounted here uniformly: every facet can
// only obtain a block through the dispatcher, so policy has a single application point —
// no endpoint can forget to add it.

package wire

import (
	"context"
	"fmt"
	"slices"

	"github.com/atmaxmoj/standmeet/cmd/server/blockwire"
	"github.com/atmaxmoj/standmeet/cmd/server/deps"
	"github.com/atmaxmoj/standmeet/cmd/server/port"
	access "github.com/atmaxmoj/standmeet/internal/access/facade"
	conversation "github.com/atmaxmoj/standmeet/internal/conversation/facade"
	corpus "github.com/atmaxmoj/standmeet/internal/corpus/facade"
	"github.com/atmaxmoj/standmeet/internal/corpus/integration"
	fp "github.com/atmaxmoj/standmeet/internal/infra/facadeparity"
	marketplace "github.com/atmaxmoj/standmeet/internal/marketplace/facade"
	owner "github.com/atmaxmoj/standmeet/internal/owner/facade"
	adminroutes "github.com/atmaxmoj/standmeet/internal/routes/admin"
	"github.com/atmaxmoj/standmeet/internal/routes/dispatcher"
	security "github.com/atmaxmoj/standmeet/internal/security/facade"
	stats "github.com/atmaxmoj/standmeet/internal/stats/facade"
)

// BuildDispatcher — assembles the outbound convergence point.
//
// The assembly root does one thing only: it wraps the repos into each domain's deps struct and
// hands them to the dispatcher (dispatcher.Collect); the dispatcher pulls the operations each
// domain's facade declares itself. The long list of `dispatcher.X(newXOps(d))` below is the
// **old shape**: declaration and implementation are spread across the dispatcher and here, one
// wire_disp_*.go per resource. They are being moved back into their domains one by one; each
// one moved removes a line from here.
func BuildDispatcher(d *deps.Runtime) *dispatcher.Dispatcher {
	resources := dispatcher.Collect(&dispatcher.Deps{
		Corpus: corpusDepsOf(d),
		// CorpusIndex — the same reading set the sandboxed retrieval block uses, so the owner
		// face's navigation (corpus.map / grep / …) and the visitor's run over one implementation.
		CorpusIndex:    CorpusIndexDeps(d),
		BannedIPs:      security.IPBanDeps{Bans: d.BannedIPRepo, Events: d.Recorder()},
		Monitor:        d.MonitorRepo,
		AllowedDomains: owner.AllowedDomainsDeps{Instance: d.InstanceRepo},
		OwnerCSS:       d.OwnerRepo, OwnerFavicon: d.OwnerRepo,
		Prompts:  owner.PromptsDeps{Prompts: d.PromptRepo},
		Settings: settingsDepsOf(d), Retention: port.Retention(d),
		SkillHandover: port.SkillHandover(d),
		// Providers — same Owners repo + provider-name validation ruler every entry must pass.
		// Spend is the other half: owner manages the tank, stats meters usage; joined here (#7).
		Providers: owner.OpsProviders{
			Providers: owner.ProvidersUseDeps{
				Owners: d.OwnerRepo, Providers: port.InferenceProviders{},
				Spend: d.InferenceUsageRepo, Events: d.Recorder(),
			},
			// ModelLister — the probe for "which models does this provider have"; unsealed on
			// the root side (same rule as MCP probe), so it comes in via deps (F-R-11).
			ModelLister: d.ProviderModels,
		},
		Keypairs: port.KeypairDeps(d), OAuth: port.OAuthDeps(d),
		Account: owner.OpsAccountDeps{
			Account:     owner.AccountDeps{Owners: d.OwnerRepo},
			Recovery:    port.RecoveryDeps(d),
			EmailChange: port.EmailChangeDeps(d),
		},
		Microsites: owner.MicrositeDeps{
			Pages: d.MicrositeRepo, Builds: d.MicrositeBuildRepo,
			Docs: d.MicrositeDocs, // per-page doc schema: create provisions, delete drops (CASCADE)
			// set_seo for the reserved home slug writes the SITE ROOT's SEO on the owner (decoupled
			// from the `home` microsite), so the owner repo is the homepage-SEO store.
			HomepageSEO: d.OwnerRepo,
			// The list must sign the preview URL — the token is signed with this
			// server-side key; the frontend never assembles it itself.
			PreviewSigningKey: d.SessionKey,
			Events:            d.Recorder,
		},
		Writings: writingsDepsOf(d), Posts: d.Posts,
		MCPServers: marketplace.MCPServersDeps{
			Servers: d.MCPServerRepo, Codes: d.CodeRepo, Prober: d.MCPProber,
		},
		// The skill use case needs the skill repo + code repo (check no code still uses it).
		Skills: marketplace.SkillsDeps{Skills: d.SkillRepo, Codes: d.CodeRepo},
		// Installing a marketplace skill fetches the remote SKILL.md + lands it as one's own.
		Marketplace: marketplace.InstallSkillDeps{
			Marketplace: d.MarketplaceClient, Skills: d.SkillRepo,
			// Seams — answers the "which seams are still missing" line (F-F-4).
			Seams: d.SeamNeeds,
		},
		Page:           pageDepsOf(d),
		SEO:            seoDepsOf(d),
		ObsidianIngest: obsidianIngestOf(d),
		AccessRequests: accessRequestDepsOf(d),
		Codes:          codeDepsOf(d),
		Embeds:         embedDepsOf(d),
		Roles:          roleDepsOf(d),
		Conversations:  conversationDepsOf(d),
		APIKeys:        apiKeyDepsOf(d),
		Instance: stats.InstanceDeps{
			System: port.NewSysInfoProvider(d), Usage: d.InferenceUsageRepo,
			Growth: d.GrowthRepo, Activity: d.ActivityRepo, Jobs: d.Jobs,
		},
		Tasks:    stats.TasksDeps{Jobs: d.Jobs, Events: d.Events},
		Webhooks: *webhooksDepsOf(d),
		Notify:   owner.NotifyDeps{Repo: d.OwnerRepo, Bus: d.Events},
		Upgrade: stats.UpgradeDeps{
			System: port.NewSysInfoProvider(d), UpgradeSources: d.Upgrade, Events: d.Recorder(),
		},
	})
	jobLoop := dispatcher.Resource{Name: "job-loop", Ops: d.JobsModule.Ops()}
	return dispatcher.New(append(append(resources, jobLoop), blockModelResources(d)...)...)
}

// blockModelResources — the resources belonging to the block model itself.
//
// They have no domain to belong to (they read the block registry and the seam slots), so their
// declaration lives on this side — see blockwire/. Split out of BuildDispatcher rather than
// inlined: that function is one long deps literal, and these four are a different category of
// thing, which is what the comment was already saying in prose.
func blockModelResources(d *deps.Runtime) []dispatcher.Resource {
	return []dispatcher.Resource{
		blockwire.BlockConfigResource(d),
		blockwire.SupplierResource(d),
		// Installing a block and grouping blocks into a bundle: the owner's half of
		// "adding a block costs no code" and the additive replacement for the
		// subtractive ACL (frontend.md §1, §3).
		blockwire.BlockResource(d),
		blockwire.BundleResource(d),
		// Standing block-lifecycle warnings (data loss on uninstall-with-data). Owner-read only;
		// the write side is internal to the delete path.
		blockwire.WarningsResource(d),
	}
}

// obsidianIngestOf — the vault-sync port for the obsidian.import op, built from the runtime repos.
// It reuses adminroutes.ObsidianDeps (the same SyncIngester the admin multipart route uses), so the
// MCP op and the admin route ingest through one code path; only the transport differs (JSON files
// here, multipart there). The dispatcher may not import the ingest layer, so this adapts
// corpus/integration's sync types to the corpus domain's VaultIngest port.
func obsidianIngestOf(d *deps.Runtime) corpus.VaultIngest {
	assets := corpus.AssetsDeps{Repo: d.AssetRepo, Storage: d.StorageClient}
	od := adminroutes.ObsidianDeps{
		Writings: d.WritingRepo,
		Assets:   d.AssetRepo,
		Storage:  d.StorageClient,
		Corpus: corpus.Deps{
			Raw: d.RawRepo, Wiki: d.WikiRepo, Output: d.OutputRepo, NoteRefs: d.NoteRefRepo,
			Subjectivity: d.SubjectivityRepo, VaultSync: d.VaultSyncRepo,
			IndexReceipt: d.IndexReceipt,
		},
		CSS: d.OwnerRepo,
		WritingsTx: corpus.WritingsTxDeps{
			Writings: d.WritingRepo, WritingRefs: d.WritingRefRepo, Assets: assets,
		},
		ImportReceipt: owner.VaultImports{Owners: d.OwnerRepo, Events: d.Recorder()},
		Log:           d.Log,
	}
	return func(
		ctx context.Context, ownerID string, files []corpus.VaultFile, authoritative bool,
	) (corpus.VaultSyncResult, error) {
		sf := make([]integration.SyncFile, len(files))
		for i := range files {
			sf[i] = integration.SyncFile{RelPath: files[i].Path, Body: []byte(files[i].Content)}
		}
		res, err := od.Ingest(ctx, ownerID, sf, integration.SyncOpts{Authoritative: authoritative})
		if err != nil {
			return corpus.VaultSyncResult{}, fmt.Errorf("obsidian ingest: %w", err)
		}
		return corpus.VaultSyncResult{
			Created: res.Created, Updated: res.Updated, Skipped: res.Skipped,
			Deleted: res.Deleted, Errors: res.Errors,
		}, nil
	}
}

func writingsDepsOf(d *deps.Runtime) corpus.OpsWritingsDeps {
	return corpus.OpsWritingsDeps{
		Writings: corpus.WritingsDeps{Writings: d.WritingRepo, Events: d.Recorder()},
		Tx: corpus.WritingsTxDeps{
			Writings: d.WritingRepo, WritingRefs: d.WritingRefRepo,
			Assets: corpus.AssetsDeps{Repo: d.AssetRepo, Storage: d.StorageClient},
		},
		Log: d.Log,
	}
}

// webhooksDepsOf — one value for the webhook ops and the embed update hook: both manage the
// same endpoints.
func webhooksDepsOf(d *deps.Runtime) *owner.WebhooksDeps {
	return &owner.WebhooksDeps{Repo: d.OwnerRepo, Bus: d.Events, Jobs: d.Jobs}
}

// embedDepsOf — an embed's update hook is a webhook endpoint the owner domain stores.
func embedDepsOf(d *deps.Runtime) access.OpsEmbeds {
	return access.OpsEmbeds{
		Embeds: d.EmbedRepo, Hooks: port.EmbedHooks{Webhooks: webhooksDepsOf(d)},
	}
}

func pageDepsOf(d *deps.Runtime) owner.OpsPage {
	return owner.OpsPage{
		Handle:    owner.HandleDeps{Owners: d.OwnerRepo},
		PublicURL: owner.PublicURLDeps{Owners: d.OwnerRepo},
	}
}

func seoDepsOf(d *deps.Runtime) owner.OpsSEO {
	// The search index follows the publish switch through the corpus_notes trigger.
	return owner.OpsSEO{SEO: d.SEORepo}
}

// accessRequestDepsOf — the request data lives in access; the approval loop (issue code +
// send mail + set replied) lives in owner.
func accessRequestDepsOf(d *deps.Runtime) owner.OpsAccessRequests {
	return owner.OpsAccessRequests{
		Requests: access.RequestsDeps{
			Repo: d.AccessRequestRepo, Owners: port.NewSoleOwnerLookup(d),
			Pool: d.DB, Events: d.Recorder(),
		},
		Approve: owner.ApproveRequestDeps{
			Reqs: d.AccessRequestRepo, Roles: d.RoleRepo, Owners: d.OwnerRepo,
			Proxy: port.OutboundSender(d), Jobs: d.Jobs, Events: d.Recorder(),
		},
	}
}

// apiKeyDepsOf — which blocks can be opened to the API facet is knowledge of the
// block registry, so it's injected from this side.
func apiKeyDepsOf(d *deps.Runtime) access.OpsAPIKeys {
	return access.OpsAPIKeys{
		Keys: d.APIKeyRepo, Roles: d.RoleRepo,
		// The fields each block occupies on this key (max_bookings...). Same
		// declaration, same mechanism as the code side, only the mount point changes —
		// without it, a quota attached to a key would have nowhere to be set (F-B-11).
		Extras:        blockwire.KeyFieldSurface(d),
		APICandidates: blockwire.APICandidateBlocks,
		Events:        d.Recorder(),
	}
}

// conversationDepsOf — the transcript needs to read back the body of cited entries, so the
// corpus repo is passed along with it.
func conversationDepsOf(d *deps.Runtime) conversation.OpsConversations {
	return conversation.OpsConversations{
		Chats: conversation.ConversationsDeps{
			Chats: d.ChatRepo, Wiki: d.WikiRepo, Writing: d.WritingRepo,
			Output:       d.OutputRepo,
			Subjectivity: corpus.NewSubjectivityCiteResolver(d.SubjectivityRepo),
		},
		Ghosts: conversation.GhostDeps{Repo: d.GhostRepo, Events: d.Recorder()},
		Corpus: corpusDepsOf(d),
		Log:    d.Log,
	}
}

// roleDepsOf — ValidBlockIDs stores a **closure**: the block registry isn't
// complete until registerAgentSkills finishes running, and the dispatcher is built before
// that. Storing a snapshot instead would leave the dock button with an empty table of valid
// blocks.
func roleDepsOf(d *deps.Runtime) access.OpsRoles {
	return access.OpsRoles{
		Roles: access.RolesDeps{
			Roles: d.RoleRepo,
			Refs:  port.NewRoleRefValidator(d),
		},
		ValidBlockIDs: dockableBlocksOf(d),
		// The fields each block occupies on a role (calendar.book's notify_owner is
		// the first one), composed into one generic facet per the manifest's RoleConfig
		// declaration — same mechanism as the code side, only the mount point changes.
		Extras: blockwire.RoleFieldSurface(d),
	}
}

// dockableBlocksOf — "given a role's set of skills, which blocks can be mounted
// on the dock".
//
// The two things are joined here because **only the root can see both at once**: the
// block registry knows which are `acl: always` and which need authorization; the skill
// library knows which tools these skills grant. The domain side only declares "give me a
// function that can answer this question".
//
// When reading skills fails, **fall back to recognizing only the unconditionally exposed
// ones** (the strictest option), rather than letting the whole table through: the lenient
// side is exactly the F-D-13 pathology — accepting a button the visitor can never see.
func dockableBlocksOf(d *deps.Runtime) func(context.Context, string, []string) []string {
	return func(ctx context.Context, ownerID string, skillIDs []string) []string {
		return d.AgentSkills.DockableBlockIDs(roleAllowedTools(ctx, d, ownerID, skillIDs))
	}
}

// roleAllowedTools — the union of all tools these skills grant (the same union as the
// session-assembly side, see `collectRoleSkillBundle`).
func roleAllowedTools(
	ctx context.Context, d *deps.Runtime, ownerID string, skillIDs []string,
) []string {
	if len(skillIDs) == 0 {
		return []string{}
	}
	skills, err := d.SkillRepo.ListByOwner(ctx, ownerID)
	if err != nil {
		return []string{}
	}
	out := []string{}
	for i := range skills {
		if slices.Contains(skillIDs, skills[i].ID) {
			out = append(out, skills[i].AllowedTools...)
		}
	}
	return out
}

func codeDepsOf(d *deps.Runtime) access.OpsCodes {
	return access.OpsCodes{
		Codes: access.CodesDeps{
			Codes: d.CodeRepo, Roles: d.RoleRepo, Sessions: d.VisitorStore, Log: d.Log,
			Events: d.Recorder(),
		},
		ACL: access.CodeACLDeps{
			Codes: d.CodeRepo, Denials: d.CodeDenialRepo, Roles: d.RoleRepo,
		},
		// The fields each block occupies on a code (booker's max_bookings is the
		// first one), composed into one generic facet per the manifest's CodeConfig
		// declaration — see wire_code_config.go.
		Extras: blockwire.CodeFieldSurface(d),
	}
}

// AdminFace — the admin HTTP facet's record in parity. It's a browser app, so it can carry
// browser flows, plaintext secrets, and multipart — the three things MCP cannot carry
// (Reach's .Except(...) allows them on this basis).
func AdminFace(d *dispatcher.Dispatcher) *dispatcher.Face {
	return d.Attach(fp.Facade{
		Name: "admin", Plane: fp.PlaneOwner, ServesRead: true, ServesActn: true,
		CanCarry: []fp.FacadeClass{fp.Browser, fp.SecretBearing, fp.Multipart},
	})
}
