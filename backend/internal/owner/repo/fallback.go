// fallback.go —— the owner's fallback policy (one jsonb document on the owner row) and the ledger
// of owner notices that went out.

package repo

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/atmaxmoj/standmeet/internal/owner/entity"
)

// FallbackPolicy —— the stored policy; '{}' reads as the zero policy (the factory default).
func (r *Repo) FallbackPolicy(ctx context.Context, ownerID string) (entity.FallbackPolicy, error) {
	var raw []byte
	err := r.conn().QueryRow(ctx,
		`SELECT fallback_policy FROM owners WHERE id::text = $1`, ownerID).Scan(&raw)
	if err != nil {
		return entity.FallbackPolicy{}, fmt.Errorf("fallback policy: %w", err)
	}
	var p entity.FallbackPolicy
	if uerr := json.Unmarshal(raw, &p); uerr != nil {
		return entity.FallbackPolicy{}, fmt.Errorf("fallback policy: %w", uerr)
	}
	return p, nil
}

// SetFallbackPolicy —— stores the policy as given (the caller validated it).
func (r *Repo) SetFallbackPolicy(
	ctx context.Context, ownerID string, p *entity.FallbackPolicy,
) error {
	raw, err := json.Marshal(p)
	if err != nil {
		return fmt.Errorf("set fallback policy: %w", err)
	}
	if _, xerr := r.conn().Exec(ctx, `UPDATE owners SET fallback_policy = $2::jsonb
		WHERE id::text = $1`, ownerID, string(raw)); xerr != nil {
		return fmt.Errorf("set fallback policy: %w", xerr)
	}
	return nil
}

// NoticeSent —— did the notice for this event already go out.
func (r *Repo) NoticeSent(ctx context.Context, eventID string) (bool, error) {
	var sent bool
	err := r.conn().QueryRow(ctx,
		`SELECT EXISTS (SELECT 1 FROM sent_notices WHERE event_id = $1)`, eventID).Scan(&sent)
	if err != nil {
		return false, fmt.Errorf("notice sent: %w", err)
	}
	return sent, nil
}

// MarkNoticeSent —— the notice for this event went out.
func (r *Repo) MarkNoticeSent(ctx context.Context, ownerID, eventID string) error {
	_, err := r.conn().Exec(ctx, `INSERT INTO sent_notices (event_id, owner_id)
		VALUES ($1, $2::uuid) ON CONFLICT (event_id) DO NOTHING`, eventID, ownerID)
	if err != nil {
		return fmt.Errorf("mark notice sent: %w", err)
	}
	return nil
}
