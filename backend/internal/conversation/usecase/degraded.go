// degraded.go —— a conversation is marked when one of its turns ran on a fallback provider or was
// held (docs/design/provider-fallback.md). The first held turn of a conversation records
// conversation.held, which tells the owner; later ones do not.

package usecase

import (
	"context"

	"github.com/atmaxmoj/standmeet/internal/conversation/repo"
	"github.com/atmaxmoj/standmeet/internal/infra/events"
	"github.com/atmaxmoj/standmeet/internal/infra/pgstore"
)

// ConversationHeld —— a visitor's question was held: no model answered it.
const ConversationHeld = "conversation.held"

// DegradedDeps —— the conversation rows and the outbox.
type DegradedDeps struct {
	Chats  *repo.ChatRepo
	Events events.Recorder
}

// MarkDegraded —— marks the conversation; a mark that moves to held records conversation.held in
// the same transaction.
func MarkDegraded(ctx context.Context, d DegradedDeps, ownerID, convID, mark string) error {
	if convID == "" {
		return nil
	}
	return pgstore.InTx(ctx, d.Chats.Pool(), func(tx pgstore.Tx) error {
		moved, err := d.Chats.With(tx).MarkDegraded(ctx, ownerID, convID, mark)
		if err != nil || !moved || mark != repo.DegradedHeld {
			return err
		}
		data := map[string]string{"conversation_id": convID}
		subject := "conversation/" + convID
		return d.Events.With(tx).Record(ctx, ownerID, ConversationHeld, subject, data)
	})
}
