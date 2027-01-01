// facade_ops.go —— the operations this domain exposes outward, re-exported for convergence.
//
// Still just a facade: aliases only. Declared in internal/owner/ops.

package owner

import (
	"github.com/atmaxmoj/standmeet/internal/owner/ops"
	"github.com/atmaxmoj/standmeet/internal/owner/skills"
)

// Types needed when declaring ops (impl: ops).
type (
	// SkillService —— the Skills subsystem service, for the skills.* handover ops.
	SkillService      = skills.Service
	AIPreset          = ops.AIPreset
	OpsAccountDeps    = ops.AccountDeps
	OpsAccessRequests = ops.AccessRequestsDeps
	OpsHostLookup     = ops.MetaLookup
	Host              = ops.Host
	OpsBookings       = ops.BookingRecorder
	OpsPage           = ops.PageOpsDeps
	OpsSEO            = ops.SEODeps
	SettingsDeps      = ops.SettingsDeps
	OpsProviders      = ops.ProvidersDeps
)

// Op groups (impl: ops).
var (
	AccessRequestOps = ops.AccessRequests
	// HostOps —— exposed to sandboxed blocks: reads owner's whitelisted fields.
	HostOps = ops.HostOps
	// BookingHostOps —— exposed to sandboxed blocks: booking.record (an outbox event).
	BookingHostOps = ops.BookingHostOps
	// PageStoreHostOps —— exposed to sandboxed blocks: read / search / append the store of the
	// microsite a turn is asked on.
	PageStoreHostOps = ops.PageStoreHostOps
	// HostOf —— the name and site URL persona's opening lines need (UX-66, site addresses).
	HostOf        = ops.HostOf
	AccountOps    = ops.Account
	AppearanceOps = ops.Appearance
	MicrositeOps  = ops.Microsites
	RetentionOps  = ops.RetentionOps
	// SkillHandoverOps —— the skills.* handover surface (an agent pulls a skill it follows).
	SkillHandoverOps = ops.SkillHandoverOps
	DomainOps        = ops.Domains
	PageOps          = ops.Page
	PromptOps        = ops.Prompts
	SEOOps           = ops.SEO
	SettingsOps      = ops.Settings
	ProviderOps      = ops.Providers
	// ProviderHealthOps —— providers.probe, provider_alerts.get / set.
	ProviderHealthOps = ops.ProviderHealth
	// FallbackOps —— fallback.get / set / explain (docs/design/provider-fallback.md).
	FallbackOps = ops.Fallback
	KeypairOps  = ops.Keypairs
	OAuthOps    = ops.OAuth
)
