// mail_provider.go —— owner.notify on provider.failing / provider.recovered (see mail.go for the
// job's shape and retry).

package subscriber

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/atmaxmoj/standmeet/internal/infra/events"
	"github.com/atmaxmoj/standmeet/internal/infra/jobs"
	"github.com/atmaxmoj/standmeet/internal/owner/usecase"
)

// providerEventData —— what a provider.failing / provider.recovered event carries.
type providerEventData struct {
	ProviderID string `json:"provider_id"`
	Label      string `json:"label"`
	Detail     string `json:"detail"`
}

// notifyProviderHealth —— mails the owner which provider and what it said. The event is recorded
// once per outage, so this needs no cap. Nothing is sent when the owner switched the alerts off,
// has no address, or has no mail supplier.
func notifyProviderHealth(ctx context.Context, d *MailDeps, ev *events.Event) error {
	var data providerEventData
	if err := json.Unmarshal(ev.Data, &data); err != nil || data.Label == "" {
		return jobs.Discard(fmt.Errorf("owner.notify: unreadable event data %s", ev.Data))
	}
	to, err := providerAlertAddress(ctx, d, ev.OwnerID)
	if err != nil || to == "" {
		return err
	}
	return mailProviderEventOnce(ctx, d, ev, &data, to)
}

// mailProviderEventOnce —— send, then mark the event as mailed on the provider's row: a second
// run of the same event sends nothing. A crash between the two sends it twice, never zero times.
func mailProviderEventOnce(
	ctx context.Context, d *MailDeps, ev *events.Event, data *providerEventData, to string,
) error {
	done, err := d.Owners.ProviderAlertMailed(ctx, ev.OwnerID, data.ProviderID, ev.ID)
	if err != nil || done {
		return err
	}
	notice := usecase.ProviderHealthNotice(ev.Type, to, data.Label, data.Detail)
	if serr := d.Mail.Send(ctx, ev.OwnerID, message(&notice, messageID(ev.ID))); serr != nil {
		return serr
	}
	return d.Owners.MarkProviderAlertMailed(ctx, ev.OwnerID, data.ProviderID, ev.ID)
}

// ConversationHeld —— the conversation domain's event type (conversation/usecase/degraded.go),
// named here by its string: the conversation facade imports this package, so this one cannot
// import it back. wire checks the two names are the same at boot.
const ConversationHeld = "conversation.held"

// notifyHeld —— owner.notify on conversation.held: a visitor's question was held by the fallback
// policy. The event is recorded once per conversation; sent_notices keeps a second run of the
// same event from mailing twice.
func notifyHeld(ctx context.Context, d *MailDeps, ev *events.Event) error {
	to, err := providerAlertAddress(ctx, d, ev.OwnerID)
	if err != nil || to == "" {
		return err
	}
	return mailHeldOnce(ctx, d, ev, to)
}

// mailHeldOnce —— send, then record the notice as sent: a crash between the two sends it twice,
// never zero times.
func mailHeldOnce(ctx context.Context, d *MailDeps, ev *events.Event, to string) error {
	sent, err := d.Owners.NoticeSent(ctx, ev.ID)
	if err != nil || sent {
		return err
	}
	notice := usecase.HeldNotice(to)
	if serr := d.Mail.Send(ctx, ev.OwnerID, message(&notice, messageID(ev.ID))); serr != nil {
		return serr
	}
	return d.Owners.MarkNoticeSent(ctx, ev.OwnerID, ev.ID)
}

// providerAlertAddress —— where this owner's provider alert goes. Empty = send nothing: the
// alerts are off, the owner has no address, or there is no mail supplier.
func providerAlertAddress(ctx context.Context, d *MailDeps, ownerID string) (string, error) {
	on, err := d.Owners.ProviderAlertsEnabled(ctx, ownerID)
	if err != nil || !on {
		return "", err
	}
	o, err := d.Owners.GetByID(ctx, ownerID)
	if err != nil || noSupplier(ctx, d, ownerID) {
		return "", err
	}
	return o.Email, nil
}
