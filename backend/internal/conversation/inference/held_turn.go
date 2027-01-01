// held_turn.go —— a turn the owner's fallback policy holds: no model is called. The visitor reads
// HeldText as the answer, and the question is kept in the transcript, where the owner reads it.

package inference

import (
	"context"
	"log/slog"
	"net/http"
)

// WriteHeldTurn —— one text frame (HeldText) and the done frame, then the question and HeldText
// are persisted as the turn.
func WriteHeldTurn(
	ctx context.Context, log *slog.Logger, w http.ResponseWriter,
	question string, persist PersistFunc,
) {
	setStreamSSEHeaders(w)
	flusher := pickFlusher(w)
	emitTextDelta(log, w, flusher, HeldText)
	if persist != nil {
		res := &TurnResult{Question: question, Answer: HeldText}
		if err := persist(context.WithoutCancel(ctx), res); err != nil {
			log.Error("held turn persist", logErrKey, err)
		}
	}
	emitDone(log, w, flusher, "end_turn")
}
