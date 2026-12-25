// microsite_rebuild.go —— an upgraded instance rebuilds its own live microsites.
//
// A microsite bundles the SDK of the release that built it, so after an upgrade its chat is still
// the old one until somebody rebuilds the page (owner, 2026-12-25: "can it update itself after each
// upgrade"). This job does it: every live build of another release is built again from its own
// source, and the result goes live in its place when it settles (settleIn).
//
//   - What a visitor sees never gets worse: the old build serves until the new one is built, and
//     keeps serving if the new one fails.
//   - The owner's work is not touched: drafts stay drafts, their builds go first, and rolling back
//     still goes to their previous version.
//
// It runs at boot, which is the upgrade, and then hourly for the pages boot could not see: rolled
// back to an old build, or restored from the trash. A run with nothing to do is one query.

package usecase

import (
	"context"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"time"

	"github.com/atmaxmoj/standmeet/internal/infra/periodic"
	"github.com/atmaxmoj/standmeet/internal/owner/repo"
)

const (
	micrositeRebuildEvery = time.Hour
	// replacedBuildKept —— how long a replaced build's files stay, for a reader with that page
	// still open. A build is ~3.4 MB, so 200 pages would otherwise add ~700 MB per release.
	replacedBuildKept = 24 * time.Hour
)

// MicrositeRebuildDeps —— the build rows, the release to rebuild for, and the output volume
// (<BuildsRoot>/<page_id>/<build_id>/dist).
type MicrositeRebuildDeps struct {
	Builds     *repo.MicrositeBuildRepo
	Log        *slog.Logger
	Version    string
	BuildsRoot string
}

// MicrositeRebuildPeriodicJobs —— the "microsite rebuild" run.
func MicrositeRebuildPeriodicJobs(d MicrositeRebuildDeps) []periodic.Job {
	return []periodic.Job{periodic.Named("microsite rebuild", micrositeRebuildEvery,
		func(ctx context.Context) error { return RebuildMicrosites(ctx, d) })}
}

// RebuildMicrosites —— queues the rebuilds that are due and removes the builds that earlier ones
// replaced.
func RebuildMicrosites(ctx context.Context, d MicrositeRebuildDeps) error {
	queued, err := d.Builds.QueueRebuilds(ctx, d.Version)
	if err != nil {
		return err
	}
	if queued > 0 {
		d.Log.Info("microsite rebuild: queued", "pages", queued, "version", d.Version)
	}
	return removeReplacedBuilds(ctx, d)
}

func removeReplacedBuilds(ctx context.Context, d MicrositeRebuildDeps) error {
	replaced, err := d.Builds.DeleteReplaced(ctx, time.Now().UTC().Add(-replacedBuildKept))
	if err != nil || d.BuildsRoot == "" {
		return err
	}
	for i := range replaced {
		// Both are formatted uuids from the database: they cannot climb out of BuildsRoot.
		dir := filepath.Join(d.BuildsRoot, replaced[i].PageID, replaced[i].ID)
		if rerr := os.RemoveAll(dir); rerr != nil {
			return fmt.Errorf("remove replaced build files: %w", rerr)
		}
	}
	return nil
}
