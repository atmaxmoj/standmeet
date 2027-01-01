// fallback.go —— the visitor path's two ports of provider fallback
// (docs/design/provider-fallback.md): where a turn runs (the owner domain decides; the face gets it
// as inference.TurnRoute), and the mark on a conversation whose turn did not run where meant (the
// conversation domain writes it).

package port

import (
	"context"

	"github.com/atmaxmoj/standmeet/cmd/server/deps"
	conversation "github.com/atmaxmoj/standmeet/internal/conversation/facade"
	"github.com/atmaxmoj/standmeet/internal/conversation/inference"
	owner "github.com/atmaxmoj/standmeet/internal/owner/facade"
)

// RouteFunc —— the face's Handlers.Route.
type RouteFunc = func(
	ctx context.Context, ownerID, providerID, model, role string,
) (inference.TurnRoute, error)

// RouteTurn —— owner.RouteTurn over the instance's provider book and usage ledger.
func RouteTurn(d *deps.Runtime) RouteFunc {
	pd := owner.ProvidersUseDeps{
		Owners: d.OwnerRepo, Spend: d.InferenceUsageRepo, Events: d.Recorder(),
	}
	return func(
		ctx context.Context, ownerID, providerID, model, role string,
	) (inference.TurnRoute, error) {
		dec, err := owner.RouteTurn(ctx, pd, ownerID, &owner.FallbackInput{
			ProviderID: providerID, Model: model, Role: role,
		})
		if err != nil {
			return inference.TurnRoute{}, err
		}
		t := &dec.Target
		return inference.TurnRoute{
			ProviderID: t.ProviderID, Model: t.Model, Hold: t.Hold, Cautious: t.Cautious,
			Degraded: dec.Degraded,
			OnDown:   routeTarget(dec.OnDown), OnOverloaded: routeTarget(dec.OnOverloaded),
		}, nil
	}
}

func routeTarget(t *owner.FallbackTarget) *inference.RouteTarget {
	if t == nil {
		return nil
	}
	return &inference.RouteTarget{
		ProviderID: t.ProviderID, Model: t.Model, Hold: t.Hold, Cautious: t.Cautious,
	}
}

// MarkDegraded —— conversation.MarkDegraded; a failure is logged, the turn goes on.
func MarkDegraded(d *deps.Runtime) func(ctx context.Context, ownerID, convID, mark string) {
	dd := conversation.DegradedDeps{Chats: d.ChatRepo, Events: d.Recorder()}
	return func(ctx context.Context, ownerID, convID, mark string) {
		if err := conversation.MarkDegraded(ctx, dd, ownerID, convID, mark); err != nil {
			d.Log.Warn("mark degraded conversation", "conversation_id", convID, "err", err)
		}
	}
}
