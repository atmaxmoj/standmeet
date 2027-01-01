// provider_health.go —— what is known about whether a provider answers, kept on its row.
//
// health_state moves between 'ok' and 'failing'. Each write here says whether it moved the state,
// so the caller records provider.failing / provider.recovered once per outage and not once per
// refused turn.
//
// The daily probe spends the owner's money. ClaimProbeDue is what bounds it: a row is handed out
// only by moving its health_probed_at mark, in one statement, so a provider is probed at most once
// per probeEveryHours however often the job runs and however many processes run it.

package repo

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

// Provider health states.
const (
	HealthOK      = "ok"
	HealthFailing = "failing"
)

// probeEveryHours —— the shortest time between two scheduled probes of one provider. An hour
// under a day, so a daily job that fires a few minutes early still finds the row due.
const probeEveryHours = 23

// failingProbeEveryMinutes —— a failing provider is asked this often instead, so a turn goes back
// to it soon after it answers again (docs/design/provider-fallback.md). A refused request is not
// billed; the one that succeeds is one token.
const failingProbeEveryMinutes = 10

// healthDetailMax —— a provider's error text is kept up to this many bytes.
const healthDetailMax = 500

// clipDetail —— detail within healthDetailMax, cut on a character boundary.
func clipDetail(detail string) string {
	if len(detail) <= healthDetailMax {
		return detail
	}
	return strings.ToValidUTF8(detail[:healthDetailMax], "")
}

// ProviderHealth —— one provider's recorded health.
type ProviderHealth struct {
	CheckedAt *time.Time
	State     string
	Detail    string
}

// ProbeTarget —— a provider the daily probe may ask now.
type ProbeTarget struct {
	OwnerID string
	ID      string
}

// SetProviderHealth —— records state ('ok' or 'failing') with the provider's answer. moved is true
// only when the row went from 'failing' to 'ok' or from anything else to 'failing': a first 'ok'
// on a never-checked row is not a recovery. An unknown provider changes nothing.
func (r *Repo) SetProviderHealth(
	ctx context.Context, ownerID, providerID, state, detail string,
) (bool, error) {
	var was string
	qerr := r.conn().QueryRow(ctx, `WITH old AS (
			SELECT id, health_state FROM owner_providers
			WHERE id::text = $1 AND owner_id::text = $2 FOR UPDATE)
		UPDATE owner_providers p
		SET health_state = $3, health_detail = $4, health_checked_at = now()
		FROM old WHERE p.id = old.id RETURNING old.health_state`,
		providerID, ownerID, state, clipDetail(detail)).Scan(&was)
	if qerr != nil {
		if errors.Is(qerr, pgx.ErrNoRows) {
			return false, nil
		}
		return false, fmt.Errorf("set provider health: %w", qerr)
	}
	if state == HealthFailing {
		return was != HealthFailing, nil
	}
	return was == HealthFailing, nil
}

// NoteProviderUnsettled —— a check that could not tell (a timeout, a rate limit, a 5xx): the
// answer and the time are kept for the owner to read, the state is left as it was.
func (r *Repo) NoteProviderUnsettled(
	ctx context.Context, ownerID, providerID, detail string,
) error {
	_, err := r.conn().Exec(ctx, `UPDATE owner_providers
		SET health_detail = $3, health_checked_at = now()
		WHERE id::text = $1 AND owner_id::text = $2`, providerID, ownerID, clipDetail(detail))
	if err != nil {
		return fmt.Errorf("note provider unsettled: %w", err)
	}
	return nil
}

// ProviderHealths —— the recorded health of each of the owner's providers, by provider id.
func (r *Repo) ProviderHealths(
	ctx context.Context, ownerID string,
) (map[string]ProviderHealth, error) {
	rows, err := r.conn().Query(ctx, `SELECT id::text, health_state, health_detail,
		health_checked_at FROM owner_providers WHERE owner_id::text = $1`, ownerID)
	if err != nil {
		return nil, fmt.Errorf("provider healths: %w", err)
	}
	defer rows.Close()
	out := map[string]ProviderHealth{}
	for rows.Next() {
		var id string
		var h ProviderHealth
		if serr := rows.Scan(&id, &h.State, &h.Detail, &h.CheckedAt); serr != nil {
			return nil, fmt.Errorf("provider healths: %w", serr)
		}
		out[id] = h
	}
	if rerr := rows.Err(); rerr != nil {
		return nil, fmt.Errorf("provider healths: %w", rerr)
	}
	return out, nil
}

// ClaimProbeDue —— the providers the daily probe asks now, each claimed by this call: one with a
// key, of an owner who left the alerts on, not claimed in the last probeEveryHours. A second call
// returns none of them until that time has passed.
func (r *Repo) ClaimProbeDue(ctx context.Context) ([]ProbeTarget, error) {
	rows, err := r.conn().Query(ctx, `UPDATE owner_providers p SET health_probed_at = now()
		FROM owners o
		WHERE o.id = p.owner_id AND o.provider_alerts_enabled AND length(p.key_enc) > 0
		  AND (p.health_probed_at IS NULL
		       OR p.health_probed_at < now() - make_interval(hours => $1::int)
		       OR (p.health_state = 'failing'
		           AND p.health_probed_at < now() - make_interval(mins => $2::int)))
		RETURNING p.owner_id::text, p.id::text`, probeEveryHours, failingProbeEveryMinutes)
	if err != nil {
		return nil, fmt.Errorf("claim probe due: %w", err)
	}
	defer rows.Close()
	var out []ProbeTarget
	for rows.Next() {
		var t ProbeTarget
		if serr := rows.Scan(&t.OwnerID, &t.ID); serr != nil {
			return nil, fmt.Errorf("claim probe due: %w", serr)
		}
		out = append(out, t)
	}
	if rerr := rows.Err(); rerr != nil {
		return nil, fmt.Errorf("claim probe due: %w", rerr)
	}
	return out, nil
}

// ProviderAlertMailed —— did the mail of this event already go out for this provider.
func (r *Repo) ProviderAlertMailed(
	ctx context.Context, ownerID, providerID, eventID string,
) (bool, error) {
	var done bool
	err := r.conn().QueryRow(ctx, `SELECT health_mailed_event = $3 FROM owner_providers
		WHERE id::text = $1 AND owner_id::text = $2`, providerID, ownerID, eventID).Scan(&done)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("provider alert mailed: %w", err)
	}
	return done, nil
}

// MarkProviderAlertMailed —— the mail of this event went out.
func (r *Repo) MarkProviderAlertMailed(
	ctx context.Context, ownerID, providerID, eventID string,
) error {
	_, err := r.conn().Exec(ctx, `UPDATE owner_providers SET health_mailed_event = $3
		WHERE id::text = $1 AND owner_id::text = $2`, providerID, ownerID, eventID)
	if err != nil {
		return fmt.Errorf("mark provider alert mailed: %w", err)
	}
	return nil
}

// ProviderAlertsEnabled —— the owner's switch for the probe and its mail.
func (r *Repo) ProviderAlertsEnabled(ctx context.Context, ownerID string) (bool, error) {
	var on bool
	err := r.conn().QueryRow(ctx,
		`SELECT provider_alerts_enabled FROM owners WHERE id::text = $1`, ownerID).Scan(&on)
	if err != nil {
		return false, fmt.Errorf("provider alerts enabled: %w", err)
	}
	return on, nil
}

// SetProviderAlertsEnabled —— writes the owner's switch.
func (r *Repo) SetProviderAlertsEnabled(ctx context.Context, ownerID string, on bool) error {
	_, err := r.conn().Exec(ctx,
		`UPDATE owners SET provider_alerts_enabled = $2 WHERE id::text = $1`, ownerID, on)
	if err != nil {
		return fmt.Errorf("set provider alerts enabled: %w", err)
	}
	return nil
}
