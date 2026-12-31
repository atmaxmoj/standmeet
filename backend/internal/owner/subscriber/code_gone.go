// code_gone.go —— what follows a revoked code: its page goes to the trash with it, when the
// binding says so (access_codes.page_on_code_gone, owner decision 2026-12-30). A subscription on
// code.revoked, run as a durable job: the revoke commits first, and a restart between the two does
// not lose the page's removal. Idempotent: the query acts only on a page that is still there.
//
// The page is closed either way (microsite_opens_without_code); this is only about whether it
// stays in the owner's list.

package subscriber

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"

	access "github.com/atmaxmoj/standmeet/internal/access/facade"
	"github.com/atmaxmoj/standmeet/internal/infra/events"
	"github.com/atmaxmoj/standmeet/internal/infra/jobs"
	"github.com/atmaxmoj/standmeet/internal/owner/repo"
)

// CodeGoneSubscriber —— the subscription (and job kind) on code.revoked.
const CodeGoneSubscriber = "microsite.code_gone"

// CodeGoneDeps —— the page rows.
type CodeGoneDeps struct {
	Pages *repo.MicrositeRepo
	Log   *slog.Logger
}

// CodeGoneSubscriptions —— the one subscription on code.revoked.
func CodeGoneSubscriptions(d *CodeGoneDeps) []events.Subscription {
	return []events.Subscription{{
		Name: CodeGoneSubscriber, Types: []string{access.CodeRevoked},
		Queue: jobs.QueueMaintenance, MaxAttempts: settledAttempts, Timeout: settledTimeout,
		Handle: func(ctx context.Context, ev events.Event) error {
			return trashGonePage(ctx, d, &ev)
		},
	}}
}

func trashGonePage(ctx context.Context, d *CodeGoneDeps, ev *events.Event) error {
	codeID, err := revokedCodeID(ev)
	if err != nil {
		return err
	}
	trashed, err := d.Pages.TrashGoneWithCode(ctx, ev.OwnerID, codeID)
	if err != nil {
		return err
	}
	if trashed {
		d.Log.Info("page went to the trash with its last code",
			"owner_id", ev.OwnerID, "code_id", codeID)
	}
	return nil
}

// revokedCodeID —— the event's code id; an event without one can never be handled.
func revokedCodeID(ev *events.Event) (string, error) {
	var data struct {
		CodeID string `json:"code_id"`
	}
	if err := json.Unmarshal(ev.Data, &data); err != nil || data.CodeID == "" {
		return "", jobs.Discard(fmt.Errorf("%s: unreadable event data %s", ev.Type, ev.Data))
	}
	return data.CodeID, nil
}
