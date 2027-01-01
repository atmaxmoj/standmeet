// fallback_model.go —— a turn's chat model with somewhere to go when its provider fails
// (docs/design/provider-fallback.md).
//
// The route decides where a turn runs and where it goes if that provider fails during the turn
// (FallbackPlan). This wraps the turn's model: a call that fails with a provider fault before any
// output is made again on the fallback provider, and every later call of the turn stays there.
// A fault after output has streamed is not retried (the visitor already has half an answer).
// A hold target does not call a model: the call fails with ErrHeld, which the visitor reads as
// HeldText.

package inference

import (
	"context"
	"errors"
	"fmt"
	"io"
	"slices"
	"sync"

	"github.com/cloudwego/eino/components/model"
	"github.com/cloudwego/eino/schema"
)

// HeldText —— what a visitor reads when the owner's policy holds the turn. No provider, no model.
const HeldText = "I can't answer questions right now. Write your question here, with a way to " +
	"reach you if you like — it is saved, and the owner will see it."

// ErrHeld —— the turn was held by the owner's fallback policy.
var ErrHeld = errors.New("inference: turn held by the fallback policy")

// cautiousNote —— added to the instructions while a turn runs on a fallback provider, when the
// owner's rule asks for it.
const cautiousNote = "This turn runs on a backup model. Answer only from the owner's notes. " +
	"When the notes do not settle a question, say so plainly and offer to pass it on. " +
	"Make no commitments, prices or dates on the owner's behalf."

const errFallbackFmt = "fallback model: %w"

// FallbackTarget —— where a failed call goes: a credential, or hold.
type FallbackTarget struct {
	Cred     *Cred
	Hold     bool
	Cautious bool
}

// FallbackPlan —— where this turn goes on each fault, and who hears that it went. Switched is
// called once, with the fault, the provider's answer, and the target.
type FallbackPlan struct {
	OnDown       *FallbackTarget
	OnOverloaded *FallbackTarget
	Switched     func(fault, detail string, to *FallbackTarget)
}

func (p *FallbackPlan) target(fault string) *FallbackTarget {
	switch fault {
	case FaultDown:
		return p.OnDown
	case FaultOverloaded:
		return p.OnOverloaded
	default:
		return nil
	}
}

// fallbackState —— shared by every copy of the model in one turn (WithTools returns copies).
type fallbackState struct {
	to   *FallbackTarget
	once sync.Once
	mu   sync.Mutex
}

type fallbackModel struct {
	primary model.ToolCallingChatModel
	plan    *FallbackPlan
	state   *fallbackState
	tools   []*schema.ToolInfo
}

// withFallback —— cm unchanged when the plan goes nowhere.
func withFallback(cm model.ToolCallingChatModel, plan *FallbackPlan) model.ToolCallingChatModel {
	if plan == nil || (plan.OnDown == nil && plan.OnOverloaded == nil) {
		return cm
	}
	return &fallbackModel{primary: cm, plan: plan, state: &fallbackState{}}
}

func (m *fallbackModel) WithTools(tools []*schema.ToolInfo) (model.ToolCallingChatModel, error) {
	p, err := m.primary.WithTools(tools)
	if err != nil {
		return nil, fmt.Errorf(errFallbackFmt, err)
	}
	return &fallbackModel{primary: p, plan: m.plan, state: m.state, tools: tools}, nil
}

func (m *fallbackModel) Generate(
	ctx context.Context, in []*schema.Message, opts ...model.Option,
) (*schema.Message, error) {
	if to := m.switched(); to != nil {
		return m.generateOn(ctx, to, in, opts)
	}
	out, err := m.primary.Generate(ctx, in, opts...)
	if to := m.switchOn(err); to != nil {
		return m.generateOn(ctx, to, in, opts)
	}
	return out, wrapModelErr(err)
}

func (m *fallbackModel) Stream(
	ctx context.Context, in []*schema.Message, opts ...model.Option,
) (*schema.StreamReader[*schema.Message], error) {
	if to := m.switched(); to != nil {
		return m.streamOn(ctx, to, in, opts)
	}
	sr, err := m.primary.Stream(ctx, in, opts...)
	if err == nil {
		sr, err = peekFirst(sr)
	}
	if to := m.switchOn(err); to != nil {
		return m.streamOn(ctx, to, in, opts)
	}
	return sr, wrapModelErr(err)
}

func wrapModelErr(err error) error {
	if err == nil {
		return nil
	}
	return fmt.Errorf(errFallbackFmt, err)
}

func (m *fallbackModel) switched() *FallbackTarget {
	m.state.mu.Lock()
	defer m.state.mu.Unlock()
	return m.state.to
}

// switchOn —— the target for this error's fault, remembered for the rest of the turn; nil = no
// fallback (no error, not a provider fault, or nowhere to go).
func (m *fallbackModel) switchOn(err error) *FallbackTarget {
	if err == nil {
		return nil
	}
	fault := FaultOf(err)
	to := m.plan.target(fault)
	if to == nil {
		return nil
	}
	m.state.once.Do(func() {
		m.state.mu.Lock()
		m.state.to = to
		m.state.mu.Unlock()
		if m.plan.Switched != nil {
			m.plan.Switched(fault, err.Error(), to)
		}
	})
	return m.switched()
}

func (m *fallbackModel) secondary(
	ctx context.Context, to *FallbackTarget,
) (model.ToolCallingChatModel, error) {
	if to.Hold {
		return nil, ErrHeld
	}
	cm, err := BuildChatModel(ctx, to.Cred)
	if err != nil || len(m.tools) == 0 {
		return cm, err
	}
	withTools, terr := cm.WithTools(m.tools)
	return withTools, wrapModelErr(terr)
}

func (m *fallbackModel) generateOn(
	ctx context.Context, to *FallbackTarget, in []*schema.Message, opts []model.Option,
) (*schema.Message, error) {
	cm, err := m.secondary(ctx, to)
	if err != nil {
		return nil, err
	}
	out, gerr := cm.Generate(ctx, instructionsFor(to, in), opts...)
	return out, wrapModelErr(gerr)
}

func (m *fallbackModel) streamOn(
	ctx context.Context, to *FallbackTarget, in []*schema.Message, opts []model.Option,
) (*schema.StreamReader[*schema.Message], error) {
	cm, err := m.secondary(ctx, to)
	if err != nil {
		return nil, err
	}
	sr, serr := cm.Stream(ctx, instructionsFor(to, in), opts...)
	return sr, wrapModelErr(serr)
}

// instructionsFor —— the messages the target gets: with cautiousNote after the leading system
// messages when its rule asks for it.
func instructionsFor(to *FallbackTarget, in []*schema.Message) []*schema.Message {
	if !to.Cautious {
		return in
	}
	at := 0
	for at < len(in) && in[at].Role == schema.System {
		at++
	}
	return slices.Insert(slices.Clone(in), at, schema.SystemMessage(cautiousNote))
}

// peekFirst —— reads the first chunk, so a provider that fails on its first read (most stream
// errors arrive there, not on opening) is seen before anything reaches the visitor. The stream is
// copied: one copy is read once and closed, the other goes on whole, first chunk included.
func peekFirst(
	sr *schema.StreamReader[*schema.Message],
) (*schema.StreamReader[*schema.Message], error) {
	copies := sr.Copy(2)
	probe, out := copies[0], copies[1]
	_, err := probe.Recv()
	probe.Close()
	if err != nil && !errors.Is(err, io.EOF) {
		out.Close()
		return nil, wrapModelErr(err)
	}
	return out, nil
}
