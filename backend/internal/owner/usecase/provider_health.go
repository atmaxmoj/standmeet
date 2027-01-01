// provider_health.go —— the owner is told when an inference provider stops working.
//
// Two signals settle one state per provider (repo.HealthOK / repo.HealthFailing):
//
//   - a visitor turn that the provider refused for credit or for the key (NoteProviderRefused);
//   - a probe: one request with a one-token answer, sent by the daily job to each provider that is
//     due (RunProviderProbe) or by the owner for one provider (ProbeProvider).
//
// provider.failing is recorded when the state moves to failing, provider.recovered when it moves
// from failing to ok; each commits with that move, so one outage is one event however many turns
// it refuses.
//
// A probe spends the owner's money. What bounds the daily job is repo.ClaimProbeDue; what bounds
// one probe is the port's implementation (one request, a one-token answer).

package usecase

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/atmaxmoj/standmeet/internal/infra/events"
	"github.com/atmaxmoj/standmeet/internal/infra/periodic"
	"github.com/atmaxmoj/standmeet/internal/infra/pgstore"
	"github.com/atmaxmoj/standmeet/internal/owner/entity"
	"github.com/atmaxmoj/standmeet/internal/owner/repo"
)

// Provider health event types.
const (
	ProviderFailing   = "provider.failing"
	ProviderRecovered = "provider.recovered"
)

// ProviderProbeJob —— the periodic job's name, as tasks.periodic lists it.
const ProviderProbeJob = "provider probe"

// providerProbeEvery —— how often the job looks for a due provider. How long one provider waits
// between two probes (a day; ten minutes while failing) is ClaimProbeDue's; this is only the lag.
const providerProbeEvery = 5 * time.Minute

// ProbeOutcome —— what one probe request showed.
type ProbeOutcome int

// Probe outcomes.
const (
	// ProbeUnsettled —— the request did not say: a timeout, a rate limit, a provider 5xx.
	ProbeUnsettled ProbeOutcome = iota
	// ProbeAnswered —— the provider answered.
	ProbeAnswered
	// ProbeRefused —— the provider refused for credit or for the key.
	ProbeRefused
)

// ProbeResult —— an outcome with the provider's own words (empty when it answered).
type ProbeResult struct {
	Detail  string
	Outcome ProbeOutcome
}

// ProviderProber —— sends ONE request with a one-token answer to one of the owner's providers.
// Implemented at the composition root: the key is opened only there.
type ProviderProber interface {
	Probe(ctx context.Context, ownerID, providerID string) ProbeResult
}

// ProviderHealthDeps —— what provider health reads and writes. Prober is nil where nothing
// probes (the visitor path only records a refusal).
type ProviderHealthDeps struct {
	Owners *repo.Repo
	Events events.Recorder
	Prober ProviderProber
}

// NoteProviderRefused —— a visitor turn on this provider was refused for credit or for the key.
// An empty providerID is the owner's default provider.
func NoteProviderRefused(
	ctx context.Context, d ProviderHealthDeps, ownerID, providerID, detail string,
) error {
	if providerID == "" {
		row, err := d.Owners.DefaultProvider(ctx, ownerID)
		if errors.Is(err, entity.ErrProviderNotFound) {
			return nil
		}
		if err != nil {
			return fmt.Errorf("default provider: %w", err)
		}
		providerID = row.ID
	}
	res := ProbeResult{Outcome: ProbeRefused, Detail: detail}
	return settleHealth(ctx, d, ownerID, providerID, res)
}

// ProbeProvider —— the owner asks one provider now: one request, then the recorded health.
func ProbeProvider(
	ctx context.Context, d ProviderHealthDeps, ownerID, providerID string,
) (repo.ProviderHealth, error) {
	if _, err := d.Owners.GetProvider(ctx, ownerID, providerID); err != nil {
		return repo.ProviderHealth{}, err
	}
	res := d.Prober.Probe(ctx, ownerID, providerID)
	if err := settleHealth(ctx, d, ownerID, providerID, res); err != nil {
		return repo.ProviderHealth{}, err
	}
	all, err := d.Owners.ProviderHealths(ctx, ownerID)
	if err != nil {
		return repo.ProviderHealth{}, err
	}
	return all[providerID], nil
}

// RunProviderProbe —— one probe of each provider that is due. A provider whose probe cannot be
// recorded does not stop the others.
func RunProviderProbe(ctx context.Context, d ProviderHealthDeps) error {
	due, err := d.Owners.ClaimProbeDue(ctx)
	if err != nil {
		return err
	}
	var first error
	for _, t := range due {
		res := d.Prober.Probe(ctx, t.OwnerID, t.ID)
		if serr := settleHealth(ctx, d, t.OwnerID, t.ID, res); serr != nil && first == nil {
			first = fmt.Errorf("provider %s: %w", t.ID, serr)
		}
	}
	return first
}

// ProviderProbePeriodicJobs —— the daily probe. No prober = no job.
func ProviderProbePeriodicJobs(d ProviderHealthDeps) []periodic.Job {
	if d.Prober == nil {
		return []periodic.Job{}
	}
	return []periodic.Job{periodic.Named(ProviderProbeJob, providerProbeEvery,
		func(ctx context.Context) error { return RunProviderProbe(ctx, d) })}
}

// settleHealth —— writes what a turn or a probe showed; the event commits with a move of the
// state.
func settleHealth(
	ctx context.Context, d ProviderHealthDeps, ownerID, providerID string, res ProbeResult,
) error {
	if res.Outcome == ProbeUnsettled {
		return d.Owners.NoteProviderUnsettled(ctx, ownerID, providerID, res.Detail)
	}
	to := settledAs(res.Outcome)
	row, err := d.Owners.GetProvider(ctx, ownerID, providerID)
	if err != nil {
		return err
	}
	data := map[string]string{
		"provider_id": providerID, "label": row.Label, "detail": res.Detail,
	}
	return pgstore.InTx(ctx, d.Owners.Pool(), func(tx pgstore.Tx) error {
		owners := d.Owners.With(tx)
		moved, serr := owners.SetProviderHealth(ctx, ownerID, providerID, to.state, res.Detail)
		if serr != nil || !moved {
			return serr
		}
		return d.Events.With(tx).Record(ctx, ownerID, to.event, "provider/"+providerID, data)
	})
}

// settlement —— the state a settled outcome writes, and the event a move to it records.
type settlement struct {
	state string
	event string
}

func settledAs(outcome ProbeOutcome) settlement {
	if outcome == ProbeRefused {
		return settlement{state: repo.HealthFailing, event: ProviderFailing}
	}
	return settlement{state: repo.HealthOK, event: ProviderRecovered}
}

// ProviderAlertsEnabled —— the owner's switch for the daily probe and its mail.
func ProviderAlertsEnabled(
	ctx context.Context, d ProviderHealthDeps, ownerID string,
) (bool, error) {
	return d.Owners.ProviderAlertsEnabled(ctx, ownerID)
}

// SetProviderAlerts —— writes the switch and returns what is stored.
func SetProviderAlerts(
	ctx context.Context, d ProviderHealthDeps, ownerID string, on bool,
) (bool, error) {
	if err := d.Owners.SetProviderAlertsEnabled(ctx, ownerID, on); err != nil {
		return false, err
	}
	return d.Owners.ProviderAlertsEnabled(ctx, ownerID)
}

// ProviderHealthNotice —— the mail for a provider.failing or provider.recovered event.
func ProviderHealthNotice(eventType, to, label, detail string) OutboundNotice {
	if eventType == ProviderFailing {
		return providerFailingNotice(to, label, detail)
	}
	return providerRecoveredNotice(to, label)
}

// providerFailingNotice —— what the owner reads when a provider starts failing.
func providerFailingNotice(to, label, detail string) OutboundNotice {
	return OutboundNotice{
		To:    to,
		Title: "Your AI provider \"" + label + "\" stopped working",
		Body: "The AI provider \"" + label + "\" on your StandMeet instance refused a request.\n" +
			"Visitors whose conversations run on it get no answer until this is fixed.\n\n" +
			"What the provider said:\n    " + detail + "\n\n" +
			"Usual causes: the account has no credit left, or the API key was revoked.\n" +
			"After you fix it, open Providers in your admin and check it, or wait for the\n" +
			"daily check. You get one more mail when it works again.\n\n" +
			"Sent via StandMeet.",
	}
}

// HeldNotice —— a visitor's question waits for the owner: the fallback policy held the turn.
func HeldNotice(to string) OutboundNotice {
	return OutboundNotice{
		To:    to,
		Title: "A visitor asked a question your page could not answer",
		Body: "Your StandMeet page could not answer a visitor just now: your fallback rules " +
			"held the conversation instead of answering on another AI.\n" +
			"The visitor was told you will see the question. It is in the conversation in your " +
			"admin (marked \"held\"), with anything else they wrote there.\n\n" +
			"Sent via StandMeet.",
	}
}

// providerRecoveredNotice —— the outage is over.
func providerRecoveredNotice(to, label string) OutboundNotice {
	return OutboundNotice{
		To:    to,
		Title: "Your AI provider \"" + label + "\" works again",
		Body: "The AI provider \"" + label + "\" on your StandMeet instance answered a check.\n" +
			"Conversations that run on it get answers again.\n\n" +
			"Sent via StandMeet.",
	}
}
