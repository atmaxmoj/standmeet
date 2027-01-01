// agent_turn_queue.go —— #7 visitor-turn concurrency guard wiring. Split from agent_turn.go to keep
// it under the file-length limit. The QueryQueue was constructed but never consulted; runAgentTurn
// now acquires a slot (per-session single-flight + global cap) and releases it on turn end.

package public

import (
	"context"
	"errors"
	"net/http"
	"sync"
	"time"

	"github.com/atmaxmoj/standmeet/internal/conversation/inference"
	"github.com/atmaxmoj/standmeet/internal/infra/apierr"
	"github.com/atmaxmoj/standmeet/internal/infra/session"
)

// dispatchTurn —— after a slot is acquired: resolve cred, preflight quota, assemble tools, run the
// agent turn (streams SSE). Split out of runAgentTurn to keep both within the route-cyclo budget.
//
// slot binds together "whose turn this is" and "when to release the slot" — they are two
// halves of the same thing: the slot is acquired by session token, and released by the same
// token (the parameter gate happened to force this more accurate shape).
func dispatchTurn(
	h *Handlers, w http.ResponseWriter, r *http.Request,
	slot *turnSlot, req *inference.AgentTurnRequest,
) {
	route := slot.route
	auth := slot.auth
	// The owner picks the model (provider / role / code); a visitor's request does not. The
	// field let any session run the owner's key on any model the provider offers (2026-10-07).
	// BYOAI names its model in its own header.
	req.Model = ""
	cred, cerr := resolveTurnCredFor(r, h, auth, route.Target())
	if cerr != nil {
		writeLLMPreStreamErr(h, w, cerr)
		return
	}
	if !preflightAgentTurnQuota(r, h, auth, w, req.ConversationID) {
		return
	}
	assembling := time.Now()
	ts := collectVisitorTools(r.Context(), h, auth, req.ConversationID, pageOfTurn(req.DocContext))
	defer closeBindings(ts.Bindings)
	// The time before "agent turn start": a turn that sat 8-11s here (dev under load) logged
	// nothing, so the slot wait and the block assembly (per-session plugin dials) were
	// indistinguishable.
	facts := profileFactsForTurn(r, h, auth)
	page := pageTextForTurn(r, h, auth, req)
	h.Log.Info("agent turn prepared", "slot_wait_ms", slot.waited.Milliseconds(),
		"assemble_ms", time.Since(assembling).Milliseconds(), "tools", len(ts.Tools),
		"fact_notes_chars", len(facts), "page_text_bytes", len(page))
	inference.RunAgentTurn(r.Context(), h.Log, teeTurn(h, r, w, req), &inference.AgentTurnInput{
		Cred: cred, Req: req,
		Tools:            ts.Tools,
		ClaimGates:       ts.ClaimGates,
		ProgressLabels:   ts.Labels,
		ReturnDirectly:   ts.ReturnDirectly,
		Mode:             auth.Data.Mode,
		Persist:          buildAgentTurnPersist(h, auth, req.ConversationID),
		RecordUsage:      buildAgentTurnUsage(h, auth),
		CrossConvContext: buildCrossConvForTurn(r, h, auth, req.ConversationID),
		ProfileFacts:     facts,
		PageText:         page,
		OwnerTimezone:    ownerTZForTurn(r, h, auth.Data.OwnerID),
		VisitorTimezone:  req.VisitorTimezone,
		SessionNotes:     ts.SessionNotes,
		MarkWaypoints:    buildAgentTurnLedger(h, auth),
		ShowToolResult:   visitorToolResult,
		Epilogue:         buildGhostForTurn(h, auth, cred, req.ConversationID),
		TurnEnded:        slot.release,
		ProviderRefused:  providerRefusedFor(r, h, auth, route.ProviderID),
		Fallback:         fallbackPlan(r, h, auth, req.ConversationID, &route),
	})
}

// providerRefusedFor —— who hears that this turn's provider refused it. A byoai turn runs on the
// visitor's own key: that refusal is the visitor's, not the owner's.
func providerRefusedFor(
	r *http.Request, h *Handlers, auth authedVisitor, providerID string,
) func(string) {
	if h.ProviderRefused == nil || auth.Data.Mode == "byoai" {
		return nil
	}
	ctx := context.WithoutCancel(r.Context())
	return func(detail string) {
		h.ProviderRefused(ctx, auth.Data.OwnerID, providerID, detail)
	}
}

// turnSlot —— the concurrency slot this turn holds: who acquired it (auth), and how to
// release it (release, idempotent). release fires via `TurnEnded` (the done-frame moment),
// not on handler return — see AgentTurnInput.TurnEnded.
type turnSlot struct {
	release func()
	auth    authedVisitor
	route   inference.TurnRoute // where the turn runs (turn_route.go)
	waited  time.Duration       // how long acquiring the slot took (logged with the assembly time)
}

// turnQueueTimeout —— max wait for a global concurrency slot before returning "server busy".
const turnQueueTimeout = 30 * time.Second

// acquireOrReject —— acquire a turn slot; on refusal write the busy status and return ok=false so
// the handler stops. Keeps runAgentTurn's cyclomatic complexity within the route budget.
func acquireOrReject(
	h *Handlers, w http.ResponseWriter, r *http.Request, auth authedVisitor,
) (func(), bool) {
	release, err := acquireTurnSlot(r.Context(), h.QueryQueue, auth.Token)
	if err != nil {
		writeTurnBusyErr(h, w, err)
		return nil, false
	}
	return release, true
}

// acquireTurnSlot —— enforce the visitor-turn concurrency guard: per-session single-flight + global
// cap. Returns a release func (call on turn end). A nil queue (unset) is a no-op.
func acquireTurnSlot(
	ctx context.Context, q *session.QueryQueue, sessionID string,
) (func(), error) {
	if q == nil {
		return func() {}, nil
	}
	if err := q.Acquire(ctx, sessionID, turnQueueTimeout); err != nil {
		return nil, err
	}
	// Idempotent: two call sites invoke this — the done-frame moment (normal path, so the
	// epilogue no longer holds this turn) and the handler's defer (fallback, for paths that
	// never reach done at all). Once means "called twice" is no longer a discipline the
	// caller has to remember ([[structure-means-no-responsibility-class]]).
	var once sync.Once
	return func() { once.Do(func() { q.Release(sessionID) }) }, nil
}

// writeTurnBusyErr —— map the queue's refusal to a user-friendly status (429 own-session busy, 503
// global saturation), never a raw error.
func writeTurnBusyErr(h *Handlers, w http.ResponseWriter, err error) {
	if errors.Is(err, session.ErrSessionBusy) {
		writeError(h.Log, w, apierr.Envelope{
			Status:  http.StatusTooManyRequests,
			Code:    "session_busy",
			Message: "You already have a message in progress — wait for it to finish.",
		})
		return
	}
	writeError(h.Log, w, apierr.Envelope{
		Status:  http.StatusServiceUnavailable,
		Code:    "server_busy",
		Message: "The server is busy right now — please try again in a moment.",
	})
}
