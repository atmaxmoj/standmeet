package usecase

import (
	"context"
	"fmt"
	"time"

	"github.com/atmaxmoj/standmeet/internal/owner/entity"
	"github.com/atmaxmoj/standmeet/internal/owner/repo"
)

// MicrositeRelease —— what this backend's own builder produces.
type MicrositeRelease struct {
	// Version —— the release. A builder of any other version gets no work.
	Version string
	// Shell —— the page template of that release (cmd/server/port.MicrositeShell), recorded on
	// each build it makes.
	Shell string
}

// ClaimBuildForBuilder —— hand the next build to a builder, but only to a builder of this
// backend's own version. During an upgrade the old builder outlives the old backend by tens of
// seconds; given work, it built pages with the old template and marked them built (prod,
// 2026-09-26). A mismatch returns ErrBuilderVersionMismatch and claims nothing; the new builder
// takes the work.
func ClaimBuildForBuilder(
	ctx context.Context, builds *repo.MicrositeBuildRepo,
	builderVersion string, own MicrositeRelease, lease time.Duration,
) (entity.MicrositeBuild, error) {
	if builderVersion != own.Version {
		return entity.MicrositeBuild{}, fmt.Errorf("%w: builder %q, backend %q",
			entity.ErrBuilderVersionMismatch, builderVersion, own.Version)
	}
	build, err := builds.ClaimPending(ctx, own.Shell, lease)
	if err != nil {
		return entity.MicrositeBuild{}, fmt.Errorf("claim build: %w", err)
	}
	return build, nil
}
