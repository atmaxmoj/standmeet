// boot_deps.go — the composition root's repo bundle + assemble helpers.
// Split out of main.go to hold the 350-line max-lines gate.

package main

import (
	"log/slog"

	"github.com/atmaxmoj/standmeet/cmd/server/deps"
	"github.com/atmaxmoj/standmeet/cmd/server/livesettings"

	"github.com/atmaxmoj/standmeet/cmd/server/config"
	"github.com/atmaxmoj/standmeet/cmd/server/port"
	"github.com/atmaxmoj/standmeet/cmd/server/wire"
	access "github.com/atmaxmoj/standmeet/internal/access/facade"
	conversation "github.com/atmaxmoj/standmeet/internal/conversation/facade"
	"github.com/atmaxmoj/standmeet/internal/conversation/inference"
	corpus "github.com/atmaxmoj/standmeet/internal/corpus/facade"
	"github.com/atmaxmoj/standmeet/internal/corpus/search"
	"github.com/atmaxmoj/standmeet/internal/infra/gotenberg"
	"github.com/atmaxmoj/standmeet/internal/infra/pgstore"
	"github.com/atmaxmoj/standmeet/internal/infra/sandbox"
	"github.com/atmaxmoj/standmeet/internal/infra/session"
	"github.com/atmaxmoj/standmeet/internal/infra/storage"
	"github.com/atmaxmoj/standmeet/internal/infra/stt"
	marketplace "github.com/atmaxmoj/standmeet/internal/marketplace/facade"
	monitor "github.com/atmaxmoj/standmeet/internal/monitor/facade"
	owner "github.com/atmaxmoj/standmeet/internal/owner/facade"
	pluginjobs "github.com/atmaxmoj/standmeet/internal/owner/jobs"
	jobcache "github.com/atmaxmoj/standmeet/internal/owner/jobs/cache"
	"github.com/atmaxmoj/standmeet/internal/owner/jobs/cues"
	jobfetch "github.com/atmaxmoj/standmeet/internal/owner/jobs/fetch"
	"github.com/atmaxmoj/standmeet/internal/owner/jobs/jobsuc"
	"github.com/atmaxmoj/standmeet/internal/owner/jobs/printsess"
	"github.com/atmaxmoj/standmeet/internal/plugin/assembly"
	"github.com/atmaxmoj/standmeet/internal/plugin/blockstore"
	"github.com/atmaxmoj/standmeet/internal/plugin/credentials"
	"github.com/atmaxmoj/standmeet/internal/plugin/credmgr"
	"github.com/atmaxmoj/standmeet/internal/plugin/nativekey"
	"github.com/atmaxmoj/standmeet/internal/plugin/registry"
	publicroutes "github.com/atmaxmoj/standmeet/internal/routes/public"
	security "github.com/atmaxmoj/standmeet/internal/security/facade"
	stats "github.com/atmaxmoj/standmeet/internal/stats/facade"
)

// repoSet —— a bundle of every postgres Repository, so wireAndServe does not need
// a `xxxRepo := postgres.NewXxx(c.db)` line for each one. Cyclo / function-length friendly.
type repoSet struct {
	instance       *owner.InstanceRepo
	owner          *owner.Repo
	keypair        *owner.KeypairRepo
	oauth          *owner.OAuthRepo
	raw            *corpus.RawRepo
	wiki           *corpus.WikiRepo
	subjectivity   *corpus.NoteRepo
	vaultSync      *corpus.VaultSyncRepo
	noteRef        *corpus.NoteRefRepo
	output         *corpus.OutputRepo
	growth         *stats.GrowthRepo
	activity       *stats.ActivityRepo
	code           *access.CodeRepo
	embed          *access.EmbedRepo
	codeDenial     *access.CodeDenialRepo
	chat           *conversation.ChatRepo
	seo            *corpus.SEORepo
	microsite      *owner.MicrositeRepo
	micrositeBuild *owner.MicrositeBuildRepo
	accessRequest  *access.RequestRepo
	jobSource      *jobsuc.JobSourceRepo
	resumeDraft    *jobsuc.ResumeDraftRepo
	application    *jobsuc.ApplicationRepo
	skill          *marketplace.SkillRepo
	mcpServer      *marketplace.MCPServerRepo
	prompt         *owner.PromptRepo
	role           *access.RoleRepo
	asset          *corpus.AssetRepo
	noteHero       *corpus.NoteHeroRepo
	writing        *corpus.WritingRepo
	writingRef     *corpus.WritingRefRepo
	blockEnable    *access.BlockEnableRepo
	ghost          *conversation.GhostRepo
	chatReport     *conversation.ChatReportRepo
	inferenceUsage *stats.InferenceUsageRepo
	bannedIP       *security.BannedIPRepo
	apiKey         *access.APIKeyRepo
	appState       *conversation.AppStateRepo
	credentials    *credentials.Repo
	assembly       *assembly.Repo
}

func newRepos(db *pgstore.Pool, sessionKey string) *repoSet {
	return &repoSet{
		instance:       owner.NewInstanceRepo(db),
		owner:          owner.NewRepo(db),
		keypair:        owner.NewKeypairRepo(db),
		oauth:          owner.NewOAuthRepo(db),
		raw:            corpus.NewRawRepo(db),
		wiki:           corpus.NewWikiRepo(db),
		subjectivity:   corpus.NewNoteRepo(db, "subjectivity"),
		vaultSync:      corpus.NewVaultSyncRepo(db),
		noteRef:        corpus.NewNoteRefRepo(db),
		output:         corpus.NewOutputRepo(db),
		growth:         stats.NewGrowthRepo(db),
		activity:       stats.NewActivityRepo(db),
		code:           access.NewCodeRepo(db),
		embed:          access.NewEmbedRepo(db),
		codeDenial:     access.NewCodeDenialRepo(db),
		chat:           conversation.NewChatRepo(db),
		seo:            corpus.NewSEORepo(db),
		microsite:      owner.NewMicrositeRepo(db),
		micrositeBuild: owner.NewMicrositeBuildRepo(db),
		accessRequest:  access.NewAccessRequestRepo(db),
		jobSource:      jobsuc.NewJobSourceRepo(db),
		resumeDraft:    jobsuc.NewResumeDraftRepo(db),
		application:    jobsuc.NewApplicationRepo(db),
		skill:          marketplace.NewSkillRepo(db),
		mcpServer:      marketplace.NewMCPServerRepo(db),
		prompt:         owner.NewPromptRepo(db),
		role:           access.NewRoleRepo(db),
		asset:          corpus.NewAssetRepo(db, sessionKey),
		noteHero:       corpus.NewNoteHeroRepo(db),
		writing:        corpus.NewWritingRepo(db),
		writingRef:     corpus.NewWritingRefRepo(db),
		blockEnable:    access.NewBlockEnableRepo(db),
		ghost:          conversation.NewGhostRepo(db),
		chatReport:     conversation.NewChatReportRepo(db),
		inferenceUsage: stats.NewInferenceUsageRepo(db),
		bannedIP:       security.NewBannedIPRepo(db),
		apiKey:         access.NewAPIKeyRepo(db),
		appState:       conversation.NewAppStateRepo(db),
		credentials:    credentials.NewRepo(db, newCredmgrSecrets(credmgr.New(blockstore.New(db)))),
		assembly:       assembly.NewRepo(db),
	}
}

// deferredWiring —— runtime objects that can only be assembled after newRepos
// (the resolver depends on the owner repo; the setup token holder only has
// plaintext after ensureSetupToken; the storage client ensures its bucket at startup).
type deferredWiring struct {
	providerResolver inference.Resolver
	setupTokenHolder *session.SetupTokenHolder
	storageClient    *storage.Client
	// live —— the running copy of the owner's instance settings (captcha, internal hosts, skill
	// catalogue); loaded at boot after migrations.
	live *livesettings.Settings
}

// maxPreviewWaiters —— preview long-polls held at once; past it a poll holds without a wake-up and
// answers at its timeout.
const maxPreviewWaiters = 64

// maxStoreStreams —— open page store streams this process holds; past it a page polls instead.
const maxStoreStreams = 512

// sttModelDir —— where the backend image bakes the speech model (backend/Dockerfile, the stt
// stage). Fixed by the image, not a knob; a build without it simply offers no mic.
const sttModelDir = "/srv/stt"

func assembleRuntimeDeps(
	log *slog.Logger, cfg *config.Config, c *conns, repos *repoSet, dw *deferredWiring,
) deps.Runtime {
	captchaVerifier := security.NewLive(dw.live.Captcha, nil)
	printStore := printsess.New(c.rdb, 0)
	searchClient := search.New(cfg.MeiliURL, cfg.MeiliKey)
	corpusIndexer := corpus.NewCorpusIndexer(searchClient, repos.vaultSync)
	rt := deps.Runtime{
		Log: log, DB: c.db, RDB: c.rdb,
		Corpus: corpus.NewCorpus(repos.raw, repos.wiki, repos.output, repos.writing),
		BuildSettled: pgstore.NewListener(
			c.db, owner.BuildSettledChannel, maxPreviewWaiters, log),
		StoreChanged: pgstore.NewListener(
			c.db, owner.StoreChangedChannel, maxStoreStreams, log),
		SelfStatPeers:    cfg.SelfStatPeers,
		StorageSecretKey: cfg.StorageSecretKey,
		BlockMarket:      marketplace.NewBlockMarket(cfg.BlockMarketNpmBaseURL),
		MonitorRepo:      monitor.NewRepo(c.db),
		Geo:              loadGeoResolver(log), ASNs: loadASResolver(log),
		StorageClient:      dw.storageClient,
		JobCachePool:       jobcache.New(c.rdb, 0),
		JobFetchRegistry:   newJobFetchRegistry(cfg),
		SessionStore:       session.NewOwnerSessionStore(c.rdb),
		RefreshStore:       session.NewRefreshStore(c.rdb),
		VisitorStore:       access.NewVisitorSessionStore(c.rdb),
		QueryQueue:         session.NewQueryQueue(cfg.QueryQueueMaxConcurrent),
		ProviderResolver:   dw.providerResolver,
		SetupTokenHolder:   dw.setupTokenHolder,
		CaptchaVerifier:    captchaVerifier,
		CaptchaEnabled:     dw.live.CaptchaOn,
		CaptchaSiteKey:     dw.live.CaptchaSiteKey,
		LiveSettings:       dw.live,
		SecureCookie:       cfg.SecureCookie,
		SeedDefaultSources: cfg.SeedDefaultSources,
		BuildsRoot:         cfg.MicrositesRoot,
		SessionKey:         cfg.SessionKey,
		SandboxRunner:      sandbox.FromEnv(cfg.SandboxDriver),
		PrintStore:         printStore,
		PdfRenderer:        buildPDFRenderer(log, cfg, printStore),
		ReportPDFRenderer:  buildReportPDFRenderer(cfg),
		Speech:             stt.New(sttModelDir),
		MarketplaceClient: marketplace.NewFromEnv(
			dw.live.SkillCatalogue, cfg.MarketplaceSkillsMPBaseURL,
		),
		AgentSkills: registry.NewRegistry(),
		Upgrade:     upgradeSources(cfg),
		// The two probes built here: unsealer reachable only from deps.go's composition root.
		MCPProber:      &mcpServerProbe{servers: &dialableMCPServers{repo: repos.mcpServer}},
		ProviderModels: &providerModelLister{owners: repos.owner},
		// BlockStores filled per block by BlockStorageInit; MicrositeDocs is the
		// doc schema; pluginRegistry is backfilled by wirePluginRegistry.
		BlockStores:   map[string]*blockstore.Store{},
		MicrositeDocs: newMicrositeDocStore(blockstore.New(c.db)),
		SearchClient:  searchClient,
		CorpusIndexer: corpusIndexer,
		// NativeKeys — one issuer for the instance; mount mints per-dial keys off it, the
		// reach-back dispatch resolves them (rule 4: the reach-back is a keyed channel).
		NativeKeys: nativekey.NewIssuer(),
	}
	setRuntimeRepos(&rt, repos)
	return rt
}

// setRuntimeRepos —— wire every postgres repo onto the runtime. Split out of assembleRuntimeDeps so
// that function stays a services/config assembler and this stays a flat repo passthrough — each
// under the function-length gate, each with one job.
func setRuntimeRepos(rt *deps.Runtime, repos *repoSet) {
	rt.InstanceRepo, rt.OwnerRepo, rt.KeypairRepo = repos.instance, repos.owner, repos.keypair
	rt.OAuthRepo = repos.oauth
	rt.WebhookSecrets = webhookSecrets(repos.owner)
	rt.RawRepo, rt.WikiRepo, rt.SubjectivityRepo = repos.raw, repos.wiki, repos.subjectivity
	rt.VaultSyncRepo, rt.NoteRefRepo, rt.OutputRepo = repos.vaultSync, repos.noteRef, repos.output
	rt.GrowthRepo, rt.ActivityRepo = repos.growth, repos.activity
	rt.CodeRepo, rt.CodeDenialRepo, rt.ChatRepo = repos.code, repos.codeDenial, repos.chat
	rt.EmbedRepo, rt.SEORepo = repos.embed, repos.seo
	rt.MicrositeRepo, rt.MicrositeBuildRepo = repos.microsite, repos.micrositeBuild
	rt.AccessRequestRepo = repos.accessRequest
	rt.JobSourceRepo, rt.ResumeDraftRepo = repos.jobSource, repos.resumeDraft
	rt.ApplicationRepo, rt.SkillRepo = repos.application, repos.skill
	rt.MCPServerRepo, rt.PromptRepo, rt.RoleRepo = repos.mcpServer, repos.prompt, repos.role
	rt.WritingRepo, rt.WritingRefRepo = repos.writing, repos.writingRef
	rt.AssetRepo, rt.NoteHeroRepo = repos.asset, repos.noteHero
	rt.BlockEnableRepo = repos.blockEnable
	rt.GhostRepo, rt.ChatReportRepo = repos.ghost, repos.chatReport
	rt.InferenceUsageRepo, rt.BannedIPRepo = repos.inferenceUsage, repos.bannedIP
	rt.APIKeyRepo, rt.AppStateRepo, rt.Credentials = repos.apiKey, repos.appState, repos.credentials
	rt.Assembly = repos.assembly
}

// buildPluginRegistry —— registers every outbound plugin currently enabled. From phase J
// on, each new outbound type adds one line here (reg.Register(pluginX.New(...))); wireup
// gets lifecycle by iterating the registry — don't scatter embedded logic across the
// composition root.
//
// Param *runtimeDeps: jobs.Plugin needs closures holding references to
// *jobsuc.JobsDeps / ResumeDeps / ApplicationsDeps etc.; those Deps fields are only
// complete after assembleRuntimeDeps finishes, so this function is called once more,
// after assemble.
func buildJobsModule(d *deps.Runtime) *pluginjobs.Plugin {
	seen := jobsuc.NewJobSeenRepo(d.DB)
	jobsDeps := jobsuc.JobsDeps{
		Sources: d.JobSourceRepo, Cache: d.JobCachePool, Registry: d.JobFetchRegistry,
		Pool: d.DB, Wait: jobsuc.FetchWait, Apps: d.ApplicationRepo, Seen: seen,
		// Read at call time: the job runtime and the bus are built after this module.
		Queue: wire.JobsQueue(d), Events: wire.EventsRecorder(d),
	}
	resumeDeps := jobsuc.ResumeDeps{
		Drafts: d.ResumeDraftRepo, Masters: jobsuc.NewResumeMasterRepo(d.DB), Cache: d.JobCachePool,
		Seen: seen, Sources: d.JobSourceRepo, Registry: d.JobFetchRegistry,
	}
	appsDeps := jobsuc.ApplicationsDeps{
		Apps: d.ApplicationRepo, Owners: d.OwnerRepo,
		Roles: d.RoleRepo, Prompts: port.PromptsByName(d),
		CVCheck: port.SubjectivityPresence(d), Renderer: d.PdfRenderer,
		// Codes — lets the composer's code picker reuse an existing active code (the access
		// CodeRepo satisfies the narrow jobsuc.CodeLookup read).
		Codes:   d.CodeRepo,
		Events:  d.Recorder(),
		Masters: resumeDeps.Masters,
	}
	return pluginjobs.New(&pluginjobs.Deps{
		Jobs:         &jobsDeps,
		Resume:       &resumeDeps,
		Applications: &appsDeps,
		Outcomes: &jobsuc.OutcomeDeps{
			Apps: d.ApplicationRepo, Events: d.Recorder(), Seen: seen,
			BoundTo: port.CodeBound(d), Revoke: port.RevokeCode(d),
		},
		DraftsRepo:  d.ResumeDraftRepo,
		AppsRepo:    d.ApplicationRepo,
		SourcesRepo: d.JobSourceRepo,
		Assistant: cues.NewAssistant(cues.New(d.RDB),
			port.ScreenAssistantPorts(d, &jobsDeps)),
		Interview: &jobsuc.InterviewDeps{
			Seen: seen, ScopeNotes: port.InterviewScopeNotes(d),
			AppResume: port.InterviewAppResume(d),
		},
		// The two builtins this plugin itself seeds (hiring prompt + role) go
		// through OwnerSeeder.
		Seed: jobsuc.SeedDeps{
			Prompts: d.PromptRepo, Roles: d.RoleRepo, Sources: d.JobSourceRepo,
			SeedDefaults: d.SeedDefaultSources,
		},
		Log: d.Log,
	})
	// There used to be a line here for ownercore — the package that wrapped every
	// owner-MCP op, a cross-domain grab-bag. Its last operation (writing long-form)
	// has moved back into the corpus domain, and the whole package was deleted.
	//
	// And there used to be a registry around this one call. That registry held
	// five interfaces — Plugin, BlockRegistrar, AdminRouter, PeriodicWorker,
	// OwnerSeeder — for exactly ONE implementation, this module. A registry with a single
	// member is not a plugin system, it is a longer way to write a variable, and it made
	// the star topology look like a design. The composition root now holds the module and
	// calls it by name, which is what it was doing anyway.
}

// buildPDFRenderer —— gotenberg.Client adapter when both GOTENBERG_URL and
// PRINT_BASE_URL are set; falls back to a noop that errors on commit if
// either is empty (lets dev / e2e start without the sidecar).
//
// buildReportPDFRenderer —— the report-download path uses gotenberg's
// convert/html directly (simple HTML doc, no print-page/printsess dance), so
// the public Handlers get a raw gotenberg client (or Noop when unconfigured →
// the route returns a friendly 503).
func buildReportPDFRenderer(cfg *config.Config) publicroutes.ReportPDFRenderer {
	if cfg.GotenbergURL == "" {
		return gotenberg.NoopClient{}
	}
	return gotenberg.New(cfg.GotenbergURL)
}

func newJobFetchRegistry(cfg *config.Config) *jobfetch.Registry {
	return jobfetch.New(&jobfetch.BaseURLs{
		Greenhouse:      cfg.JobFetchGreenhouseBaseURL,
		Lever:           cfg.JobFetchLeverBaseURL,
		Ashby:           cfg.JobFetchAshbyBaseURL,
		RemoteOK:        cfg.JobFetchRemoteOKBaseURL,
		WWR:             cfg.JobFetchWWRBaseURL,
		HN:              cfg.JobFetchHNBaseURL,
		SmartRecruiters: cfg.JobFetchSmartRecruitersBaseURL,
		Workable:        cfg.JobFetchWorkableBaseURL,
		JBA:             cfg.JobFetchJBABaseURL,
		Workday:         cfg.JobFetchWorkdayBaseURL,
		BambooHR:        cfg.JobFetchBambooHRBaseURL,
		Jobicy:          cfg.JobFetchJobicyBaseURL,
		Remotive:        cfg.JobFetchRemotiveBaseURL,
		Himalayas:       cfg.JobFetchHimalayasBaseURL,
		WorkingNomads:   cfg.JobFetchWorkingNomadsBaseURL,
		Recruitee:       cfg.JobFetchRecruiteeBaseURL,
	})
}
