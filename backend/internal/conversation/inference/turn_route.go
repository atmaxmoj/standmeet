// turn_route.go —— where a visitor turn runs, as the face carries it
// (docs/design/provider-fallback.md). The owner domain decides (owner.RouteTurn); the composition
// root copies its decision into this shape, so the visitor face reaches no domain directly.

package inference

// RouteTarget —— a provider and a model ("" = that provider's own), or held.
type RouteTarget struct {
	ProviderID string
	Model      string
	Hold       bool
	Cautious   bool
}

// TurnRoute —— where the turn runs, whether that is a fallback, and where it goes if its provider
// fails during the turn (nil = nowhere).
type TurnRoute struct {
	OnDown       *RouteTarget
	OnOverloaded *RouteTarget
	ProviderID   string
	Model        string
	Hold         bool
	Cautious     bool
	Degraded     bool
}

// Target —— where the turn itself runs.
func (r *TurnRoute) Target() *RouteTarget {
	return &RouteTarget{
		ProviderID: r.ProviderID, Model: r.Model, Hold: r.Hold, Cautious: r.Cautious,
	}
}
