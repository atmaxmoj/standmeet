package subscriber_test

// The sample event of the provider-health mail for the idempotency test in mail_test.go.

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/atmaxmoj/standmeet/internal/infra/events"
	"github.com/atmaxmoj/standmeet/internal/owner/subscriber"
	"github.com/atmaxmoj/standmeet/internal/owner/usecase"
)

// alertSample — the sample events of the alert mails (provider health, held questions); any other
// type has none yet, and the idempotency test says so.
func (f *mailFixture) alertSample(t *testing.T, typ string) events.Event {
	t.Helper()
	switch typ {
	case usecase.ProviderFailing, usecase.ProviderRecovered:
		return f.providerEvent(t, typ)
	case subscriber.ConversationHeld:
		return f.heldEvent()
	default:
		t.Fatalf("a mail subscription listens to %s: add a sample event for it", typ)
		return events.Event{}
	}
}

// heldEvent — a conversation.held event.
func (f *mailFixture) heldEvent() events.Event {
	return events.Event{
		ID: "ev-held", OwnerID: f.owner, Type: subscriber.ConversationHeld,
		Subject: "conversation/c-1", Data: json.RawMessage(`{"conversation_id":"c-1"}`),
	}
}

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
