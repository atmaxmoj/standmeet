// fallback.go —— the owner's fallback policy: what a turn does when its provider cannot answer
// (docs/design/provider-fallback.md).
//
// Rules are data, not code: an ordered list, first match wins, then the default rule, which always
// exists. The zero policy is the factory default: the next provider in the book that is not
// failing, with the cautious instructions on.

package entity

import (
	"errors"
	"fmt"
	"slices"
)

// Fallback conditions.
const (
	FallbackDown        = "down"         // the provider refused for credit or for the key
	FallbackOverloaded  = "overloaded"   // rate limited, overloaded, 5xx, timeout
	FallbackBudgetBelow = "budget_below" // the provider's budget is below a share the owner set
)

// Fallback actions.
const (
	FallbackNext     = "next"     // the next provider in order that is not failing
	FallbackProvider = "provider" // one provider the owner named, with its model or a named one
	FallbackHold     = "hold"     // no model: the visitor is told the owner cannot answer now
)

// maxBelowPercent —— a budget rule's share is a percentage strictly between 0 and 100.
const maxBelowPercent = 99

// ErrBadFallbackPolicy —— a policy that cannot be applied; the message says which part.
var ErrBadFallbackPolicy = errors.New("bad fallback policy")

// FallbackAction —— what to do instead. Cautious nil = on.
type FallbackAction struct {
	Cautious   *bool  `json:"cautious,omitempty"`
	Do         string `json:"do"`
	ProviderID string `json:"provider_id,omitempty"`
	Model      string `json:"model,omitempty"`
}

// FallbackRule —— a condition, the roles it applies to (none = every role), and an action.
type FallbackRule struct {
	FallbackAction

	When         string   `json:"when"`
	Roles        []string `json:"roles,omitempty"`
	BelowPercent int      `json:"below_percent,omitempty"`
}

// FallbackPolicy —— provider order (ids; a provider not listed follows, in book order), the rules,
// and the default rule.
type FallbackPolicy struct {
	Default FallbackAction `json:"default"`
	Order   []string       `json:"order"`
	Rules   []FallbackRule `json:"rules"`
}

// IsCautious —— the cautious instructions are on unless the owner turned them off.
func (a *FallbackAction) IsCautious() bool { return a.Cautious == nil || *a.Cautious }

// Verb —— the action, the default one when empty.
func (a *FallbackAction) Verb() string {
	if a.Do == "" {
		return FallbackNext
	}
	return a.Do
}

// Covers —— does this rule apply to a turn of this role.
func (r *FallbackRule) Covers(role string) bool {
	return len(r.Roles) == 0 || slices.Contains(r.Roles, role)
}

// Validate —— every rule and the default rule can be applied.
func (p *FallbackPolicy) Validate() error {
	for i := range p.Rules {
		if err := p.Rules[i].validate(); err != nil {
			return fmt.Errorf("%w: rule %d: %w", ErrBadFallbackPolicy, i+1, err)
		}
	}
	if err := p.Default.validate(); err != nil {
		return fmt.Errorf("%w: default rule: %w", ErrBadFallbackPolicy, err)
	}
	return nil
}

func (r *FallbackRule) validate() error {
	if err := r.validateWhen(); err != nil {
		return err
	}
	return r.FallbackAction.validate()
}

func (r *FallbackRule) validateWhen() error {
	switch r.When {
	case FallbackDown, FallbackOverloaded:
		return nil
	case FallbackBudgetBelow:
		return validPercent(r.BelowPercent)
	default:
		return fmt.Errorf("when must be down, overloaded or budget_below, not %q", r.When)
	}
}

func validPercent(p int) error {
	if p < 1 || p > maxBelowPercent {
		return errors.New("below_percent must be 1 to 99")
	}
	return nil
}

func (a *FallbackAction) validate() error {
	switch a.Verb() {
	case FallbackNext, FallbackHold:
		return nil
	case FallbackProvider:
		if a.ProviderID == "" {
			return errors.New("provider_id is required with do: provider")
		}
		return nil
	default:
		return fmt.Errorf("do must be next, provider or hold, not %q", a.Do)
	}
}
