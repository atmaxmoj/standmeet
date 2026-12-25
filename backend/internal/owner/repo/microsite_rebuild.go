// microsite_rebuild.go —— the rows behind "an upgraded instance rebuilds its live microsites"
// (usecase/microsite_rebuild.go). The rules are in the queries.

package repo

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/atmaxmoj/standmeet/internal/infra/pgstore"
	"github.com/atmaxmoj/standmeet/internal/owner/db"
	"github.com/atmaxmoj/standmeet/internal/owner/entity"
)

// QueueRebuilds —— one pending rebuild for every live build that a release other than version
// built. Returns how many it queued.
func (r *MicrositeBuildRepo) QueueRebuilds(ctx context.Context, version string) (int64, error) {
	n, err := db.New(r.conn()).QueueMicrositeRebuilds(ctx, version)
	if err != nil {
		return 0, fmt.Errorf("queue microsite rebuilds: %w", err)
	}
	return n, nil
}

// ServeRebuild —— puts a built rebuild live in place of the build it repeats, if that one still
// is. Does nothing for the owner's own build.
func (r *MicrositeBuildRepo) ServeRebuild(ctx context.Context, buildID string) error {
	id, err := pgstore.ParseUUID(buildID)
	if err != nil {
		return fmt.Errorf("parse build id: %w", err)
	}
	if err = db.New(r.conn()).ServeMicrositeRebuild(ctx, id); err != nil {
		return fmt.Errorf("serve microsite rebuild: %w", err)
	}
	return nil
}

// DeleteReplaced —— deletes the builds a rebuild finished before `before` has replaced, and returns
// them (ID and PageID only): their files are the caller's.
func (r *MicrositeBuildRepo) DeleteReplaced(
	ctx context.Context, before time.Time,
) ([]entity.MicrositeBuild, error) {
	rows, err := db.New(r.conn()).DeleteReplacedMicrositeBuilds(ctx,
		pgtype.Timestamptz{Time: before, Valid: true})
	if err != nil {
		return nil, fmt.Errorf("delete replaced microsite builds: %w", err)
	}
	out := make([]entity.MicrositeBuild, 0, len(rows))
	for _, row := range rows {
		out = append(out, entity.MicrositeBuild{
			ID: pgstore.FormatUUID(row.ID), PageID: pgstore.FormatUUID(row.PageID),
		})
	}
	return out, nil
}
