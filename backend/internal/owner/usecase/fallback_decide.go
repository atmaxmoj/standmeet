// fallback_decide.go —— the one decision of provider fallback (docs/design/provider-fallback.md):
// given the owner's policy, the state of each provider, the provider and model a turn is meant to
// run on, its role and a fault, where the turn runs. The router and the dry run (fallback.explain)
// both call DecideFallback, so "what would happen" and "what happened" cannot differ.

package usecase

import (
	"slices"

	"github.com/atmaxmoj/standmeet/internal/owner/entity"
	"github.com/atmaxmoj/standmeet/internal/owner/repo"
)

// FaultNone —— the provider is answering.
const FaultNone = "none"

// ProviderState —— one provider with a key: its health, and the share of its budget left (-1 =
// no budget set).
type ProviderState struct {
	ID            string
	State         string
	BudgetPercent int
}

// FallbackTarget —— where a turn runs: a provider and a model (” = that provider's own), or held.
// Rule is the index of the rule that chose it, -1 for the default rule.
type FallbackTarget struct {
	ProviderID string
	Model      string
	Rule       int
	Hold       bool
	Cautious   bool
}

// FallbackDecision —— where this turn runs, whether that is a fallback, and where it goes if its
// provider fails during the turn (nil = nowhere: the turn fails as it always did).
type FallbackDecision struct {
	OnDown       *FallbackTarget
	OnOverloaded *FallbackTarget
	Reason       string
	Target       FallbackTarget // where the turn itself runs
	Degraded     bool
}

// FallbackInput —— one decision's inputs. Fault ” = read it from the providers' state.
type FallbackInput struct {
	Providers  []ProviderState // in the owner's order
	ProviderID string
	Model      string
	Role       string
	Fault      string
	Policy     entity.FallbackPolicy
}

// DecideFallback —— the decision.
func DecideFallback(in *FallbackInput) FallbackDecision {
	fault := in.Fault
	if fault == "" {
		fault = liveFault(in)
	}
	meant := FallbackDecision{Target: FallbackTarget{
		ProviderID: in.ProviderID, Model: in.Model, Rule: -1,
	}}
	if fault == FaultNone {
		meant.OnDown = targetFor(in, entity.FallbackDown)
		meant.OnOverloaded = targetFor(in, entity.FallbackOverloaded)
		return meant
	}
	t := targetFor(in, fault)
	if t == nil {
		return meant
	}
	return FallbackDecision{Target: *t, Degraded: true, Reason: fault}
}

// liveFault —— down when the provider is marked failing; budget_below when a budget rule for
// this role matches its budget; none otherwise.
func liveFault(in *FallbackInput) string {
	cur := stateOf(in.Providers, in.ProviderID)
	if cur.State == repo.HealthFailing {
		return entity.FallbackDown
	}
	if budgetRuleMatches(in, cur.BudgetPercent) {
		return entity.FallbackBudgetBelow
	}
	return FaultNone
}

func budgetRuleMatches(in *FallbackInput, percent int) bool {
	if percent < 0 {
		return false
	}
	return slices.ContainsFunc(in.Policy.Rules, func(r entity.FallbackRule) bool {
		return r.When == entity.FallbackBudgetBelow && r.Covers(in.Role) && percent < r.BelowPercent
	})
}

// targetFor —— the first rule for this fault and role, else the default rule, applied. nil = the
// action has nowhere to go (no other provider that is not failing).
func targetFor(in *FallbackInput, fault string) *FallbackTarget {
	for i := range in.Policy.Rules {
		r := &in.Policy.Rules[i]
		if r.When == fault && r.Covers(in.Role) {
			return apply(in, &r.FallbackAction, i)
		}
	}
	return apply(in, &in.Policy.Default, -1)
}

func apply(in *FallbackInput, a *entity.FallbackAction, rule int) *FallbackTarget {
	if a.Verb() == entity.FallbackHold {
		return &FallbackTarget{Hold: true, Rule: rule}
	}
	if named := namedTarget(in, a, rule); named != nil {
		return named
	}
	return nextTarget(in, a, rule)
}

// namedTarget —— the provider a "provider" rule names, when it is another one and not failing.
func namedTarget(in *FallbackInput, a *entity.FallbackAction, rule int) *FallbackTarget {
	if a.Verb() != entity.FallbackProvider {
		return nil
	}
	p := stateOf(in.Providers, a.ProviderID)
	if p.ID == "" || p.ID == in.ProviderID || p.State == repo.HealthFailing {
		return nil
	}
	return &FallbackTarget{ProviderID: p.ID, Model: a.Model, Rule: rule, Cautious: a.IsCautious()}
}

// nextTarget —— the next provider in order that is not failing; nil when there is none.
func nextTarget(in *FallbackInput, a *entity.FallbackAction, rule int) *FallbackTarget {
	next := nextHealthy(in.Providers, in.ProviderID)
	if next == "" {
		return nil
	}
	return &FallbackTarget{ProviderID: next, Rule: rule, Cautious: a.IsCautious()}
}

func nextHealthy(providers []ProviderState, skip string) string {
	for _, p := range providers {
		if p.ID != skip && p.State != repo.HealthFailing {
			return p.ID
		}
	}
	return ""
}

func stateOf(providers []ProviderState, id string) ProviderState {
	for _, p := range providers {
		if p.ID == id {
			return p
		}
	}
	return ProviderState{BudgetPercent: -1}
}
