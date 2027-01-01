package subscriber_test

// The sample event of the provider-health mail for the idempotency test in mail_test.go.

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/atmaxmoj/standmeet/internal/infra/events"
)

// providerEvent — a provider.failing / provider.recovered event of a provider the owner has.
func (f *mailFixture) providerEvent(t *testing.T, typ string) events.Event {
	t.Helper()
	var id string
	if err := f.pool.QueryRow(context.Background(), `INSERT INTO owner_providers
		(owner_id, label, provider) VALUES ($1, 'work-key', 'anthropic') RETURNING id`, f.owner,
	).Scan(&id); err != nil {
		t.Fatalf("seed provider: %v", err)
	}
	return events.Event{
		ID: "ev-" + typ, OwnerID: f.owner, Type: typ, Subject: "provider/" + id,
		Data: json.RawMessage(
			`{"provider_id":"` + id + `","label":"work-key","detail":"credit balance is too low"}`),
	}
}
