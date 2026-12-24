// facade_ops.go — the actions this domain exposes outward, re-exported for the convergence point.
//
// Still just a facade: aliases only. Declared in internal/corpus/ops; the convergence point
// imports this file to gather them.

package corpus

import (
	"github.com/atmaxmoj/standmeet/internal/corpus/ops"
	"github.com/atmaxmoj/standmeet/internal/corpus/posts"
)

// Types needed when declaring operations (implemented in: ops).
type (
	OpsWritingsDeps = ops.WritingsDeps
	// VaultIngest — the vault-sync port for obsidian.import; the composition root adapts
	// corpus/integration's sync types to it (the dispatcher may not import that layer).
	VaultIngest     = ops.VaultIngest
	VaultFile       = ops.VaultFile
	VaultSyncResult = ops.VaultSyncResult
)

// Operation groups (implemented in: ops).
var (
	AssetOps        = ops.AssetOps
	CorpusReadOps   = ops.CorpusReads
	CorpusTreeOps   = ops.CorpusTree
	CorpusSearchOps = ops.CorpusSearch
	CorpusNavOps    = ops.CorpusNav
	CorpusWriteOps  = ops.CorpusWrites
	CorpusI18nOps   = ops.I18nOps
	CorpusRuleOps   = ops.RuleOps
	RuleAuditOps    = ops.RuleAuditOps
	SubjectivityOps = ops.Subjectivity
	WritingOps      = ops.Writings
	ObsidianSyncOps = ops.ObsidianSync
	// WithPostOps —— the corpus ops with genre "post" routed to the posts service.
	WithPostOps = ops.WithPosts
)

// Posts (implemented in: posts).
type (
	PostsService = posts.Service
	PostsDeps    = posts.Deps
	PostsViewer  = posts.Viewer
	PostView     = posts.PublicView
	PostsPage    = posts.TimelinePage
	PostsArgs    = posts.TimelineArgs
)

// Posts constructors and declarations (implemented in: posts).
var (
	NewPosts       = posts.New
	NewPostsReader = posts.NewReader
	PostEventTypes = posts.EventTypes
	PostRetention  = posts.Retention
	ErrPostsCursor = posts.ErrBadCursor
)
