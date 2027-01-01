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

// notifyProviderHealth —— mails the owner which provider and what it said. The event is recorded
// once per outage, so this needs no cap. Nothing is sent when the owner switched the alerts off,
// has no address, or has no mail supplier.
func notifyProviderHealth(ctx context.Context, d *MailDeps, ev *events.Event) error {
	var data struct {
		Label  string `json:"label"`
		Detail string `json:"detail"`
	}
	if err := json.Unmarshal(ev.Data, &data); err != nil || data.Label == "" {
		return jobs.Discard(fmt.Errorf("owner.notify: unreadable event data %s", ev.Data))
	}
	to, err := providerAlertAddress(ctx, d, ev.OwnerID)
	if err != nil || to == "" {
		return err
	}
	notice := usecase.ProviderHealthNotice(ev.Type, to, data.Label, data.Detail)
	return d.Mail.Send(ctx, ev.OwnerID, message(&notice, messageID(ev.ID)))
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
