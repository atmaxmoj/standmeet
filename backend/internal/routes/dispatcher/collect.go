// collect.go -- everything the convergence point does: import each domain's facade,
// gather what they declare into resources.
//
// This file is the table of contents for "everything this instance can do outward" --
// one line per domain. It knows nothing of any domain's internal structure, only each
// domain's front door; what an operation looks like and how it works is up to the domain.
//
// Deps is filled by the composition root (it knows which repos are running). The
// convergence point constructs nothing.

package dispatcher

import (
	"slices"

	access "github.com/atmaxmoj/standmeet/internal/access/facade"
	conversation "github.com/atmaxmoj/standmeet/internal/conversation/facade"
	corpus "github.com/atmaxmoj/standmeet/internal/corpus/facade"
	marketplace "github.com/atmaxmoj/standmeet/internal/marketplace/facade"
	monitor "github.com/atmaxmoj/standmeet/internal/monitor/facade"
	owner "github.com/atmaxmoj/standmeet/internal/owner/facade"
	security "github.com/atmaxmoj/standmeet/internal/security/facade"
	stats "github.com/atmaxmoj/standmeet/internal/stats/facade"
)

// Deps -- the dependency bundle each domain needs to declare its outward operations,
// filled by the composition root.
type Deps struct {
	// Tasks —— the job runtime and the event bus (the Tasks panel).
	Tasks stats.TasksDeps
	// Webhooks —— the endpoint store, the bus and the job rows (webhooks.*).
	Webhooks owner.WebhooksDeps
	// Notify —— the rule and linked-chat store, and the bus (notify.*).
	Notify         owner.NotifyDeps
	AccessRequests owner.OpsAccessRequests
	Codes          access.OpsCodes
	Embeds         access.OpsEmbeds
	Corpus         corpus.Deps
	CorpusIndex    *corpus.IndexDeps // the corpus reading set (owner-face navigation ops)
	Writings       corpus.OpsWritingsDeps
	Posts          *corpus.PostsService // genre "post" on the corpus.* verbs
	Retention      *owner.RetentionDeps // the ephemeral clock: retention.pin, retention.restore
	SkillHandover  *owner.SkillService  // the skills.* handover (an agent pulls a skill it follows)
	// ObsidianIngest — the vault-sync port for obsidian.import (owner MCP + admin). The
	// composition root adapts corpus/integration's sync types to it; the dispatcher may not
	// import that layer.
	ObsidianIngest corpus.VaultIngest
	Instance       stats.InstanceDeps
	Upgrade        stats.UpgradeDeps
	Page           owner.OpsPage
	Account        owner.OpsAccountDeps
	Roles          access.OpsRoles
	SEO            owner.OpsSEO
	Marketplace    marketplace.InstallSkillDeps
	Microsites     owner.MicrositeDeps
	Skills         marketplace.SkillsDeps
	MCPServers     marketplace.MCPServersDeps
	OwnerCSS       owner.CSSStore
	OwnerFavicon   owner.FaviconStore
	BannedIPs      security.IPBanDeps
	Monitor        *monitor.Repo
	AllowedDomains owner.AllowedDomainsDeps
	APIKeys        access.OpsAPIKeys
	Conversations  conversation.OpsConversations
	Providers      owner.OpsProviders
	ProviderHealth owner.ProviderHealthDeps
	Keypairs       owner.KeypairDeps
	OAuth          owner.OAuthDeps
	Prompts        owner.PromptsDeps
	Settings       owner.SettingsDeps
}

// Collect -- gathers each domain's declared operations into the resource list. One
// resource per line.
func Collect(d *Deps) []Resource {
	return []Resource{
		{Name: "subjectivity", Ops: corpus.SubjectivityOps(d.Corpus)},
		{Name: "corpus", Ops: corpus.WithPostOps(slices.Concat(
			corpus.CorpusReadOps(d.Corpus), corpus.CorpusSearchOps(d.Corpus),
			corpus.CorpusWriteOps(d.Corpus), corpus.CorpusI18nOps(),
			corpus.CorpusTreeOps(d.Corpus),
		), d.Posts)},
		{Name: "rules", Ops: slices.Concat(
			corpus.CorpusRuleOps(d.Corpus), corpus.RuleAuditOps(d.Corpus),
		)},
		{Name: "corpus_nav", Ops: corpus.CorpusNavOps(d.CorpusIndex)},
		{Name: "assets", Ops: corpus.AssetOps(d.Corpus)},
		{Name: "ip_bans", Ops: security.IPBanOps(d.BannedIPs)},
		{Name: "monitor", Ops: MonitorOps(d.Monitor)},
		{Name: "tasks", Ops: stats.TasksOps(d.Tasks)},
		{Name: "events", Ops: stats.EventOps(d.Tasks)},
		{Name: "webhooks", Ops: owner.WebhookOps(d.Webhooks)},
		{Name: "notify", Ops: owner.NotifyOps(d.Notify)},
		{Name: "domains", Ops: owner.DomainOps(d.AllowedDomains)},
		{Name: "appearance", Ops: owner.AppearanceOps(d.OwnerCSS, d.OwnerFavicon)},
		{Name: "prompts", Ops: owner.PromptOps(d.Prompts)},
		{Name: "settings", Ops: owner.SettingsOps(&d.Settings)},
		{Name: "providers", Ops: slices.Concat(owner.ProviderOps(d.Providers),
			owner.ProviderHealthOps(d.ProviderHealth), owner.FallbackOps(d.Providers.Providers))},
		{Name: "account", Ops: owner.AccountOps(&d.Account)},
		{Name: "keypairs", Ops: owner.KeypairOps(d.Keypairs)},
		{Name: "oauth", Ops: owner.OAuthOps(d.OAuth)},
		{Name: "microsites", Ops: owner.MicrositeOps(d.Microsites)},
		{Name: "retention", Ops: owner.RetentionOps(d.Retention)},
		{Name: "skill_handover", Ops: owner.SkillHandoverOps(d.SkillHandover)},
		{Name: "writings", Ops: corpus.WritingOps(d.Writings)},
		{Name: "obsidian", Ops: corpus.ObsidianSyncOps(d.ObsidianIngest, d.Corpus)},
		// The two upgrade endpoints belong to instance too -- one resource, two
		// declaration groups.
		{Name: "instance", Ops: append(
			stats.InstanceOps(d.Instance), stats.UpgradeOps(d.Upgrade)...,
		)},
		{Name: "mcp_servers", Ops: marketplace.MCPServerOps(d.MCPServers)},
		{Name: "skills", Ops: marketplace.SkillOps(d.Skills)},
		{Name: "marketplace", Ops: marketplace.MarketplaceOps(d.Marketplace)},
		{Name: "codes", Ops: access.CodeOps(&d.Codes)},
		{Name: "embeds", Ops: access.EmbedOps(d.Embeds)},
		{Name: "access_requests", Ops: owner.AccessRequestOps(&d.AccessRequests)},
		{Name: "seo", Ops: owner.SEOOps(&d.SEO)},
		{Name: "page", Ops: owner.PageOps(d.Page)},
		{Name: "roles", Ops: access.RoleOps(d.Roles)},
		{Name: "conversations", Ops: conversation.ConversationOps(&d.Conversations)},
		{Name: "api_keys", Ops: access.APIKeyOps(d.APIKeys)},
	}
}
