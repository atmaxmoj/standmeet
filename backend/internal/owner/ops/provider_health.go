// provider_health.go —— the owner's view of whether each provider answers: the health on every
// row of providers.list, "check this one now", and the switch for the daily check and its mail.

package ops

import (
	"context"
	"encoding/json"
	"time"

	fp "github.com/atmaxmoj/standmeet/internal/infra/facadeparity"
	"github.com/atmaxmoj/standmeet/internal/owner/repo"
	"github.com/atmaxmoj/standmeet/internal/owner/usecase"
)

// ProviderHealth —— providers.probe, provider_alerts.get / set.
func ProviderHealth(d usecase.ProviderHealthDeps) []fp.Op {
	return []fp.Op{
		{
			ID: "providers.probe", Danger: fp.DangerSpend,
			Description: "Check one provider now: sends it ONE request with a one-token answer " +
				"(a fraction of a cent; a refused request is not billed) and returns its " +
				"health. state: ok, failing (it refused for credit or for the key), or empty " +
				"when the check could not tell; detail is the provider's own answer.",
			InputSchema: providerIDSchema,
			Kind:        fp.Action,
			Reach:       fp.OwnerAction(),
			Invoke:      probeProvider(d),
		},
		{
			ID: "provider_alerts.get",
			Description: "Whether the daily provider check is on: one one-token request to each " +
				"provider with a key, once a day, and a mail to the owner when a provider " +
				"starts failing or works again.",
			InputSchema: noArgs,
			Kind:        fp.Read,
			Reach:       fp.OwnerRead(),
			Invoke:      getProviderAlerts(d),
		},
		{
			ID: "provider_alerts.set", Danger: fp.DangerAuthority,
			Description: "Turn the daily provider check and its mail on or off. Off sends no " +
				"check request and no mail; a provider that refuses a visitor's turn is " +
				"still shown as failing in providers.list.",
			InputSchema: monitoringSchema,
			Kind:        fp.Action,
			Reach:       fp.OwnerAction(),
			Invoke:      setProviderAlerts(d),
		},
	}
}

// healthOut —— one provider's recorded health. checked_at null = never checked.
type healthOut struct {
	CheckedAt *time.Time `json:"checked_at"`
	State     string     `json:"state"`
	Detail    string     `json:"detail"`
}

func healthPayload(h repo.ProviderHealth) healthOut {
	return healthOut{State: h.State, Detail: h.Detail, CheckedAt: h.CheckedAt}
}

// probeOut —— the answer of providers.probe.
type probeOut struct {
	ID     string    `json:"id"`
	Health healthOut `json:"health"`
}

// alertsOut —— the answer of provider_alerts.get / set.
type alertsOut struct {
	Enabled bool `json:"enabled"`
}

func probeProvider(d usecase.ProviderHealthDeps) fp.Invoke {
	return func(ctx context.Context, ownerID string, raw json.RawMessage) (json.RawMessage, error) {
		var in struct {
			ID string `json:"id"`
		}
		if err := json.Unmarshal(raw, &in); err != nil || in.ID == "" {
			return nil, fp.BadInput("id is required")
		}
		h, err := usecase.ProbeProvider(ctx, d, ownerID, in.ID)
		if err != nil {
			return nil, providerErr("probe provider", err)
		}
		return json.Marshal(probeOut{ID: in.ID, Health: healthPayload(h)})
	}
}

func getProviderAlerts(d usecase.ProviderHealthDeps) fp.Invoke {
	return func(ctx context.Context, ownerID string, _ json.RawMessage) (json.RawMessage, error) {
		on, err := usecase.ProviderAlertsEnabled(ctx, d, ownerID)
		if err != nil {
			return nil, providerErr("provider alerts", err)
		}
		return json.Marshal(alertsOut{Enabled: on})
	}
}

func setProviderAlerts(d usecase.ProviderHealthDeps) fp.Invoke {
	return func(ctx context.Context, ownerID string, raw json.RawMessage) (json.RawMessage, error) {
		var in monitoringArgs
		if err := json.Unmarshal(raw, &in); err != nil {
			return nil, fp.BadInput("invalid arguments: " + err.Error())
		}
		on, err := usecase.SetProviderAlerts(ctx, d, ownerID, in.Enabled)
		if err != nil {
			return nil, providerErr("set provider alerts", err)
		}
		return json.Marshal(alertsOut{Enabled: on})
	}
}
