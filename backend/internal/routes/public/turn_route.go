// turn_route.go —— where a visitor turn runs under the owner's fallback policy
// (docs/design/provider-fallback.md). The decision is the owner domain's (Handlers.Route); this
// file only carries it: the provider and model the turn resolves, where it goes if that provider
// fails during the turn, and the held turn that calls no model.

package public

import (
	"context"
	"net/http"

	"github.com/atmaxmoj/standmeet/internal/conversation/inference"
)

// Conversation marks (conversation/repo/degraded.go).
const (
	markFallback = "fallback"
	markHeld     = "held"
)

// routeTurn —— the decision for this turn. A byoai turn, an instance without routing, or a
// routing error keeps the turn where the session was meant to run.
func routeTurn(r *http.Request, h *Handlers, auth authedVisitor) inference.TurnRoute {
	meant := inference.TurnRoute{ProviderID: auth.Data.ProviderID, Model: auth.Data.Model}
	if !routed(h, auth) {
		return meant
	}
	d, err := h.Route(r.Context(), auth.Data.OwnerID, auth.Data.ProviderID, auth.Data.Model,
		roleNameOf(auth))
	if err != nil {
		h.Log.Warn("route turn: kept the session's provider", "err", err)
		return meant
	}
	return d
}

// routed —— a byoai turn runs on the visitor's own key: the owner's policy does not route it.
func routed(h *Handlers, auth authedVisitor) bool {
	return h.Route != nil && auth.Data.Mode != "byoai"
}

func roleNameOf(auth authedVisitor) string {
	if auth.Data.RoleSnapshot == nil {
		return ""
	}
	return auth.Data.RoleSnapshot.RoleName()
}

// dispatchRoutedTurn —— a held turn is answered without a model; any other turn runs on the
// decision's provider, marked when that is a fallback.
func dispatchRoutedTurn(
	h *Handlers, w http.ResponseWriter, r *http.Request,
	slot *turnSlot, req *inference.AgentTurnRequest,
) {
	route := routeTurn(r, h, slot.auth)
	if route.Hold {
		heldTurn(h, w, r, slot, req)
		return
	}
	if route.Degraded {
		markConversation(r.Context(), h, slot.auth, req.ConversationID, markFallback)
	}
	slot.route = route
	dispatchTurn(h, w, r, slot, req)
}

// heldTurn —— the visitor reads that the owner cannot answer now; the question is kept, and the
// conversation is marked held (which tells the owner once).
func heldTurn(
	h *Handlers, w http.ResponseWriter, r *http.Request,
	slot *turnSlot, req *inference.AgentTurnRequest,
) {
	defer slot.release()
	markHeldNow(r.Context(), h, slot.auth, req.ConversationID)
	inference.WriteHeldTurn(r.Context(), h.Log, teeTurn(h, r, w, req), req.UserMessage,
		buildAgentTurnPersist(h, slot.auth, req.ConversationID))
}

func markHeldNow(ctx context.Context, h *Handlers, auth authedVisitor, convID string) {
	markConversation(ctx, h, auth, convID, markHeld)
}

func markConversation(ctx context.Context, h *Handlers, auth authedVisitor, convID, mark string) {
	if h.MarkDegraded != nil {
		h.MarkDegraded(context.WithoutCancel(ctx), auth.Data.OwnerID, convID, mark)
	}
}

// fallbackPlan —— where the turn goes if its provider fails during it. A target whose provider
// cannot be resolved (no key) is dropped.
func fallbackPlan(
	r *http.Request, h *Handlers, auth authedVisitor, convID string, route *inference.TurnRoute,
) *inference.FallbackPlan {
	plan := &inference.FallbackPlan{
		OnDown:       resolveTarget(r, h, auth, route.OnDown),
		OnOverloaded: resolveTarget(r, h, auth, route.OnOverloaded),
	}
	plan.Switched = switchedFor(r, h, auth, convID, route.ProviderID)
	return plan
}

func resolveTarget(
	r *http.Request, h *Handlers, auth authedVisitor, t *inference.RouteTarget,
) *inference.FallbackTarget {
	if t == nil || t.Hold {
		return heldTarget(t)
	}
	return credTarget(r, h, auth, t)
}

func credTarget(
	r *http.Request, h *Handlers, auth authedVisitor, t *inference.RouteTarget,
) *inference.FallbackTarget {
	cred, err := resolveTurnCredFor(r, h, auth, t)
	if err != nil {
		return nil
	}
	return &inference.FallbackTarget{Cred: cred, Cautious: t.Cautious}
}

func heldTarget(t *inference.RouteTarget) *inference.FallbackTarget {
	if t == nil {
		return nil
	}
	return &inference.FallbackTarget{Hold: true}
}

// switchedFor —— when a turn leaves its provider: the provider that refused is marked failing (and
// the owner told once), and the conversation is marked.
func switchedFor(
	r *http.Request, h *Handlers, auth authedVisitor, convID, providerID string,
) func(fault, detail string, to *inference.FallbackTarget) {
	ctx := context.WithoutCancel(r.Context())
	return func(fault, detail string, to *inference.FallbackTarget) {
		if fault == inference.FaultDown && h.ProviderRefused != nil {
			h.ProviderRefused(ctx, auth.Data.OwnerID, providerID, detail)
		}
		markConversation(ctx, h, auth, convID, markOf(to))
	}
}

func markOf(to *inference.FallbackTarget) string {
	if to.Hold {
		return markHeld
	}
	return markFallback
}
