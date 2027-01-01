// fallback.go —— provider fallback's reads and writes: the policy, and the inputs of one decision
// (fallback_decide.go) read from the owner's book.

package usecase

import (
	"context"
	"errors"
	"fmt"
	"slices"

	"github.com/atmaxmoj/standmeet/internal/infra/apierr"
	"github.com/atmaxmoj/standmeet/internal/owner/entity"
	"github.com/atmaxmoj/standmeet/internal/owner/repo"
)

// FallbackPolicy —— the owner's policy as stored (the zero policy = the factory default).
func FallbackPolicy(
	ctx context.Context, d ProvidersDeps, ownerID string,
) (entity.FallbackPolicy, error) {
	return d.Owners.FallbackPolicy(ctx, ownerID)
}

// SetFallbackPolicy —— validates the policy against the rules and the owner's book, then stores it.
func SetFallbackPolicy(
	ctx context.Context, d ProvidersDeps, ownerID string, p *entity.FallbackPolicy,
) error {
	if err := p.Validate(); err != nil {
		return err
	}
	rows, err := d.Owners.ListProviders(ctx, ownerID)
	if err != nil {
		return fmt.Errorf("list providers: %w", err)
	}
	if uerr := unknownProvider(p, rows); uerr != nil {
		return uerr
	}
	return d.Owners.SetFallbackPolicy(ctx, ownerID, p)
}

func unknownProvider(p *entity.FallbackPolicy, rows []repo.ProviderRow) error {
	known := func(id string) bool {
		return slices.ContainsFunc(rows, func(r repo.ProviderRow) bool { return r.ID == id })
	}
	ids := slices.Clone(p.Order)
	for i := range p.Rules {
		ids = append(ids, p.Rules[i].ProviderID)
	}
	ids = append(ids, p.Default.ProviderID)
	for _, id := range ids {
		if id != "" && !known(id) {
			return fmt.Errorf("%w: no provider %q in the book", entity.ErrBadFallbackPolicy, id)
		}
	}
	return nil
}

// RouteTurn —— where a turn of this role, meant for providerID (” = the default) and model, runs.
// Fault ” = read from the providers' state; fallback.explain passes one to ask "what if".
func RouteTurn(
	ctx context.Context, d ProvidersDeps, ownerID string, in *FallbackInput,
) (FallbackDecision, error) {
	if in.ProviderID == "" {
		id, err := DefaultProviderID(ctx, d, ownerID)
		if err != nil {
			return FallbackDecision{}, err
		}
		in.ProviderID = id
	}
	states, err := providerStates(ctx, d, ownerID)
	if err != nil {
		return FallbackDecision{}, err
	}
	p, err := d.Owners.FallbackPolicy(ctx, ownerID)
	if err != nil {
		return FallbackDecision{}, err
	}
	in.Policy, in.Providers = p, inOrder(states, p.Order)
	return DecideFallback(in), nil
}

// providerStates —— the owner's providers that have a key, in book order, with health and budget.
func providerStates(ctx context.Context, d ProvidersDeps, ownerID string) ([]ProviderState, error) {
	rows, err := d.Owners.ListProviders(ctx, ownerID)
	if err != nil {
		return nil, fmt.Errorf("list providers: %w", err)
	}
	healths, err := d.Owners.ProviderHealths(ctx, ownerID)
	if err != nil {
		return nil, err
	}
	rows = slices.DeleteFunc(rows, func(r repo.ProviderRow) bool { return !r.KeyConfigured })
	out := make([]ProviderState, 0, len(rows))
	for i := range rows {
		pct, perr := budgetPercent(ctx, d, &rows[i])
		if perr != nil {
			return nil, perr
		}
		out = append(out, ProviderState{
			ID: rows[i].ID, State: healths[rows[i].ID].State, BudgetPercent: pct,
		})
	}
	return out, nil
}

// budgetPercent —— the share of the provider's budget left, -1 when it has none.
func budgetPercent(ctx context.Context, d ProvidersDeps, row *repo.ProviderRow) (int, error) {
	left, err := ProviderRemaining(ctx, d.Spend, row)
	if err != nil || left == nil || row.GasTokens == nil || *row.GasTokens <= 0 {
		return -1, err
	}
	return int(*left * 100 / *row.GasTokens), nil
}

// inOrder —— the providers in the owner's order; one the order does not name follows, in book
// order.
func inOrder(states []ProviderState, order []string) []ProviderState {
	rank := func(id string) int {
		if i := slices.Index(order, id); i >= 0 {
			return i
		}
		return len(order)
	}
	out := slices.Clone(states)
	slices.SortStableFunc(out, func(a, b ProviderState) int { return rank(a.ID) - rank(b.ID) })
	return out
}

// FallbackErr —— a policy error is the caller's to fix; anything else is ours.
func FallbackErr(err error) bool {
	return errors.Is(err, entity.ErrBadFallbackPolicy) || errors.Is(err, apierr.ErrEmptyField)
}
