// host.go —— what this domain exposes to **sandboxed blocks** (inbound direction).
//
// Two things. owner.meta reads the owner's **whitelisted** fields. Anything not whitelisted is
// refused — a sandbox can ask "what timezone is the owner in", it can't scoop up the whole
// owner record along the way. The whitelist is hardcoded here; adding a field means editing
// this one line, visible to review. booking.record lets the booking block tell the owner's
// instance that a booking changed (an outbox event, and the owner's notice).

package ops

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/atmaxmoj/standmeet/internal/infra/hostop"
	"github.com/atmaxmoj/standmeet/internal/owner/entity"
	"github.com/atmaxmoj/standmeet/internal/owner/repo"
	"github.com/atmaxmoj/standmeet/internal/owner/usecase"
)

// MetaLookup —— fetches the owner record (whitelisted fields only, read-only).
type MetaLookup interface {
	GetByID(ctx context.Context, ownerID string) (entity.Owner, error)
}

// HostOf —— the owner's full name and the site's public URL, best-effort: no lookup wired /
// lookup fails → both empty.
//
// "Who is behind this instance" is persona's opening line (UX-66), and "where this site lives"
// follows it (a visitor asking for the wiki's address was told the notes don't hold it). **Every**
// path that assembles a persona has to ask the same question: /sessions assembling the one for a
// real visitor, /diag/session assembling the one it self-verifies against. It lives here so both
// sides ask the same thing — if one quietly swaps a field, the hash the other reports
// stops matching what actually went out.
func HostOf(ctx context.Context, owners MetaLookup, ownerID string) Host {
	if owners == nil || ownerID == "" {
		return Host{}
	}
	row, err := owners.GetByID(ctx, ownerID)
	if err != nil {
		return Host{}
	}
	return Host{Name: row.FullName, SiteURL: row.PublicURL}
}

// Host —— the facts of the system a visitor's persona speaks for, read from the owner's own
// record and never from the corpus: who the owner is, and where this site lives.
type Host struct {
	Name    string
	SiteURL string
}

// HostOps —— owner.meta.
func HostOps(owners MetaLookup) []hostop.Op {
	return []hostop.Op{{
		Name: "owner.meta",
		Description: "Read one whitelisted owner field (timezone / full_name / email). " +
			"Anything else is refused — this is not a way to read the owner row.",
		Invoke: readOwnerMeta(owners),
	}}
}

// BookingRecorder —— records one booking event into the outbox (usecase.BookingRecorder in prod).
type BookingRecorder interface {
	RecordBooking(ctx context.Context, in *usecase.BookingRecord) error
}

// BookingHostOps —— booking.record: the booking block says a booking was created, cancelled or
// rescheduled. The event (and a new booking's owner notice) is committed before the op answers
// ok, so a booking that answered ok cannot lose its notice to a restart.
func BookingHostOps(rec BookingRecorder) []hostop.Op {
	return []hostop.Op{{
		Name: "booking.record",
		Description: "Record that a booking was created / cancelled / rescheduled " +
			"(event booking.<event>, subject booking/<booking_id>). A created booking may carry " +
			"the owner's notice {summary, visitor_name, start_at}; the host mails it.",
		Invoke: recordBooking(rec),
	}}
}

// bookingRecordReq —— the wire shape of booking.record.
type bookingRecordReq struct {
	Notice    *bookingNoticeReq `json:"notice"`
	OwnerID   string            `json:"owner_id"`
	Event     string            `json:"event"`
	BookingID string            `json:"booking_id"`
}

// bookingNoticeReq —— the owner's notice as the block hands it over.
type bookingNoticeReq struct {
	StartAt     time.Time `json:"start_at"`
	Summary     string    `json:"summary"`
	VisitorName string    `json:"visitor_name"`
}

func recordBooking(rec BookingRecorder) hostop.Invoke {
	return func(ctx context.Context, raw json.RawMessage) (json.RawMessage, error) {
		var req bookingRecordReq
		if err := json.Unmarshal(raw, &req); err != nil {
			return nil, fmt.Errorf("booking.record: decode: %w", err)
		}
		in := &usecase.BookingRecord{
			OwnerID: req.OwnerID, Type: "booking." + req.Event, BookingID: req.BookingID,
		}
		if n := req.Notice; n != nil {
			in.Notice = &repo.BookingNotice{
				OwnerID: req.OwnerID, BookingID: req.BookingID, StartAt: n.StartAt,
				Summary: n.Summary, VisitorName: n.VisitorName,
			}
		}
		if err := rec.RecordBooking(ctx, in); err != nil {
			return nil, fmt.Errorf("booking.record: %w", err)
		}
		return json.RawMessage(`{"ok":true}`), nil
	}
}

func readOwnerMeta(owners MetaLookup) hostop.Invoke {
	return func(ctx context.Context, raw json.RawMessage) (json.RawMessage, error) {
		var req struct {
			OwnerID string `json:"owner_id"`
			Field   string `json:"field"`
		}
		if err := json.Unmarshal(raw, &req); err != nil {
			return nil, fmt.Errorf("owner.meta: decode: %w", err)
		}
		row, err := owners.GetByID(ctx, req.OwnerID)
		if err != nil {
			return nil, fmt.Errorf("owner.meta: %w", err)
		}
		return whitelistedField(&row, req.Field)
	}
}

// whitelistedField —— the whitelist lives here, one single copy. A name not in the table →
// refuse, don't return an empty value: a sandbox asking for something the host won't give
// should hear "not allowed", not be left thinking the owner just never filled it in.
func whitelistedField(row *entity.Owner, field string) (json.RawMessage, error) {
	served := map[string]string{
		"timezone":  row.ProfileTimezone,
		"full_name": row.FullName,
		"email":     row.Email,
	}
	val, ok := served[field]
	if !ok {
		return nil, fmt.Errorf("owner.meta: field %q not allowed", field)
	}
	out, err := json.Marshal(map[string]string{"value": val})
	if err != nil {
		return nil, fmt.Errorf("owner.meta: marshal: %w", err)
	}
	return out, nil
}
