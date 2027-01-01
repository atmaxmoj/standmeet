// provider_probe.go —— the two adapters of provider health: the probe request, and the visitor
// path's "this provider refused a turn".
//
// The probe spends the owner's money, so its cost is fixed here and nowhere else: ONE request,
// non-streaming, one short user message, an answer capped at one token, on the provider's own
// model. At 10 input tokens and 1 output token that is a fraction of a cent on any model; a
// refused request is not billed. The model is the row's own on purpose: it is the one visitors
// run on, so a model the provider no longer serves shows up as well.

package port

import (
	"context"
	"time"

	"github.com/atmaxmoj/standmeet/cmd/server/deps"
	"github.com/atmaxmoj/standmeet/internal/conversation/inference"
	owner "github.com/atmaxmoj/standmeet/internal/owner/facade"
)

const (
	probeMaxTokens = 1
	probeTimeout   = 30 * time.Second
	probeMessage   = "hi"
)

// ProviderProber —— owner.ProviderProber over the instance's resolver and model client.
type ProviderProber struct {
	Resolver inference.Resolver
}

// Probe —— one request. Answered = ok; refused for credit or key = refused; anything else (no key
// on the row, a timeout, a rate limit, a 5xx) does not settle the state.
func (p ProviderProber) Probe(ctx context.Context, ownerID, providerID string) owner.ProbeResult {
	ctx, cancel := context.WithTimeout(ctx, probeTimeout)
	defer cancel()
	cred, err := p.Resolver.Resolve(ctx, &inference.ResolveInput{
		OwnerID: ownerID, ProviderID: providerID,
	})
	if err != nil {
		return owner.ProbeResult{Outcome: owner.ProbeUnsettled, Detail: err.Error()}
	}
	_, err = inference.Generate(ctx, cred, &inference.ChatRequest{
		Messages:  []inference.ChatRequestMsg{{Role: "user", Content: probeMessage}},
		MaxTokens: probeMaxTokens,
	})
	if err == nil {
		return owner.ProbeResult{Outcome: owner.ProbeAnswered}
	}
	if detail, refused := inference.ProviderRefusal(err); refused {
		return owner.ProbeResult{Outcome: owner.ProbeRefused, Detail: detail}
	}
	return owner.ProbeResult{Outcome: owner.ProbeUnsettled, Detail: err.Error()}
}

// ProviderHealth —— provider health's deps with the prober attached: what the probe op and the
// daily job need.
func ProviderHealth(d *deps.Runtime) owner.ProviderHealthDeps {
	return owner.ProviderHealthDeps{
		Owners: d.OwnerRepo, Events: d.Recorder(),
		Prober: ProviderProber{Resolver: d.ProviderResolver},
	}
}

// ProviderRefused —— the visitor path's report of a refused turn. A failure to record it is
// logged: the turn has already ended for the visitor.
func ProviderRefused(
	d *deps.Runtime,
) func(ctx context.Context, ownerID, providerID, detail string) {
	return func(ctx context.Context, ownerID, providerID, detail string) {
		hd := owner.ProviderHealthDeps{Owners: d.OwnerRepo, Events: d.Recorder()}
		if err := owner.NoteProviderRefused(ctx, hd, ownerID, providerID, detail); err != nil {
			d.Log.Warn("record provider refusal",
				"owner_id", ownerID, "provider_id", providerID, "err", err)
		}
	}
}
