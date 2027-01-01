// degraded.go —— the mark a conversation carries when a turn did not run where it was meant to
// (docs/design/provider-fallback.md): 'fallback' or 'held'. 'held' is not overwritten by
// 'fallback': the owner is looking for the questions nobody answered.

package repo

import (
	"context"
	"fmt"
)

// Conversation marks.
const (
	DegradedFallback = "fallback"
	DegradedHeld     = "held"
)

// MarkDegraded —— sets the mark; true when this call moved it (so 'held' is told once).
func (r *ChatRepo) MarkDegraded(ctx context.Context, ownerID, convID, mark string) (bool, error) {
	tag, err := r.conn().Exec(ctx, `UPDATE conversations SET degraded = $3
		WHERE id::text = $1 AND owner_id::text = $2 AND degraded <> $3 AND degraded <> 'held'`,
		convID, ownerID, mark)
	if err != nil {
		return false, fmt.Errorf("mark degraded: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}
