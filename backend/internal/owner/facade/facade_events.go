// facade_events.go —— the owner domain's event declarations and the use cases that record them
// outside the op layer (impl: usecase). Aliases only.

package owner

import (
	"github.com/atmaxmoj/standmeet/internal/owner/repo"
	"github.com/atmaxmoj/standmeet/internal/owner/usecase"
)

// Types.
type (
	VaultImports         = usecase.VaultImports
	MicrositeRebuildDeps = usecase.MicrositeRebuildDeps
	MicrositeRelease     = usecase.MicrositeRelease
)

// Declarations.
var (
	OwnerEventTypes       = usecase.OwnerEventTypes
	GasRefillPeriodicJobs = usecase.GasRefillPeriodicJobs
	// MicrositeTrashPeriodicJobs —— the daily purge of pages deleted more than 90 days ago.
	MicrositeTrashPeriodicJobs = usecase.MicrositeTrashPeriodicJobs
	// MicrositeRebuildPeriodicJobs —— live pages of another release are built again.
	MicrositeRebuildPeriodicJobs = usecase.MicrositeRebuildPeriodicJobs
	// Retention —— the ephemeral clock (docs/design/job-loop-retention.md).
	RetentionPeriodicJobs = usecase.RetentionPeriodicJobs
	RetentionEventTypes   = usecase.RetentionEventTypes
	NewRetentionRepo      = repo.NewRetentionRepo
	TouchPage             = usecase.TouchPage
	SlugExpired           = usecase.SlugExpired
	NoteGasExhausted      = usecase.NoteGasExhausted
	// Provider health (usecase/provider_health.go): a refused turn, and the daily probe.
	NoteProviderRefused       = usecase.NoteProviderRefused
	ProviderProbePeriodicJobs = usecase.ProviderProbePeriodicJobs
)

// ProbeResult —— what one probe request showed; ProviderProber sends it (the composition root's).
type (
	ProbeResult        = usecase.ProbeResult
	ProviderProber     = usecase.ProviderProber
	ProviderHealthDeps = usecase.ProviderHealthDeps
	// Provider fallback (usecase/fallback.go): where a turn runs.
	FallbackInput    = usecase.FallbackInput
	FallbackDecision = usecase.FallbackDecision
	FallbackTarget   = usecase.FallbackTarget
)

// RouteTurn —— where a turn runs under the owner's fallback policy.
var RouteTurn = usecase.RouteTurn

// Probe outcomes.
const (
	ProbeUnsettled = usecase.ProbeUnsettled
	ProbeAnswered  = usecase.ProbeAnswered
	ProbeRefused   = usecase.ProbeRefused
)
