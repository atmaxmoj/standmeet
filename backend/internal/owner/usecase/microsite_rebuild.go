// microsite_rebuild.go —— the instance rebuilds its own live microsites when their shell changes.
//
// A microsite follows the SDK of the site: it imports it when the page opens, so an upgrade needs
// no build (docs/design/microsites-mount-corpus-and-code.md §7.A). What a build does carry of ours
// is its shell: the builder's template (entry, theme, traffic script). When a release changes the
// template, this job builds every live page in another shell again from its own source, and the
// result goes live in its place when it settles (settleIn). A release that leaves the template
// alone builds nothing.
//
//   - What a visitor sees never gets worse: the old build serves until the new one is built, and
//     keeps serving if the new one fails.
//   - The owner's work is not touched: drafts stay drafts, their builds go first, and rolling back
//     still goes to their previous version.
//
// It runs hourly, so an upgrade with a new shell is picked up within the hour (at boot if the last
// run is older than that). The later runs find pages rolled back to an old build or restored from
// the trash. A run with nothing to do is one query.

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
	// still open.
	replacedBuildKept = 24 * time.Hour
)

// MicrositeRebuildDeps —— the build rows, the shell live pages should be in, and the output volume
// (<BuildsRoot>/<page_id>/<build_id>/dist).
type MicrositeRebuildDeps struct {
	Builds     *repo.MicrositeBuildRepo
	Log        *slog.Logger
	Shell      string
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
	queued, err := d.Builds.QueueRebuilds(ctx, d.Shell)
	if err != nil {
		return err
	}
	if queued > 0 {
		d.Log.Info("microsite rebuild: queued", "pages", queued, "shell", d.Shell)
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
