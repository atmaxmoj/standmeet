// fallback.go —— the owner's fallback policy over MCP and admin: read it, replace it, and the dry
// run ("what would happen") with the router's own decision (docs/design/provider-fallback.md).

package ops

import (
	"context"
	"encoding/json"

	fp "github.com/atmaxmoj/standmeet/internal/infra/facadeparity"
	"github.com/atmaxmoj/standmeet/internal/owner/entity"
	"github.com/atmaxmoj/standmeet/internal/owner/usecase"
)

// Fallback —— fallback.get / fallback.set / fallback.explain.
func Fallback(d usecase.ProvidersDeps) []fp.Op {
	return []fp.Op{
		{
			ID: "fallback.get",
			Description: "The owner's fallback policy: what a visitor turn does when its AI " +
				"provider cannot answer. order: provider ids, first choice first. rules: first " +
				"match wins; each has when (down | overloaded | budget_below with " +
				"below_percent), roles (empty = all), do (next | provider with provider_id and " +
				"model | hold) and cautious. default: the rule used when none matches.",
			InputSchema: noArgs, Kind: fp.Read, Reach: fp.OwnerRead(),
			Invoke: getFallback(d),
		},
		{
			ID: "fallback.set", Danger: fp.DangerAuthority,
			Description: "Replace the whole fallback policy (same shape as fallback.get). To " +
				"reorder, add or delete a rule, send the list as it should be. 'next' uses the " +
				"next provider in order that is not failing; 'hold' calls no model and tells " +
				"the visitor the owner cannot answer now, and that the question is saved. " +
				"cautious (default on) adds instructions to stay within the notes while on a " +
				"fallback provider.",
			InputSchema: fallbackPolicySchema, Kind: fp.Action, Reach: fp.OwnerAction(),
			Invoke: setFallback(d),
		},
		{
			ID: "fallback.explain",
			Description: "Dry run, writes nothing: for a turn meant for provider_id in role, " +
				"and a fault (none | down | overloaded | budget_below; empty = the providers' " +
				"state now), which rule matches (-1 = the default rule), which provider and " +
				"model answer, or hold. The router makes the same decision.",
			InputSchema: fallbackExplainSchema, Kind: fp.Read, Reach: fp.OwnerRead(),
			Invoke: explainFallback(d),
		},
	}
}

var (
	fallbackActionProps = `"do":{"type":"string","enum":["next","provider","hold"]},
		"provider_id":{"type":"string"},"model":{"type":"string"},"cautious":{"type":"boolean"}`
	fallbackPolicySchema = json.RawMessage(`{"type":"object","properties":{
		"order":{"type":"array","items":{"type":"string"}},
		"rules":{"type":"array","items":{"type":"object","properties":{
			"when":{"type":"string","enum":["down","overloaded","budget_below"]},
			"below_percent":{"type":"integer"},
			"roles":{"type":"array","items":{"type":"string"}},` + fallbackActionProps + `},
			"required":["when"]}},
		"default":{"type":"object","properties":{` + fallbackActionProps + `}}}}`)
	fallbackExplainSchema = json.RawMessage(`{"type":"object","properties":{
		"provider_id":{"type":"string",
			"description":"The provider the turn is meant for; empty = the default."},
		"model":{"type":"string"},
		"role":{"type":"string","description":"The role's name, e.g. hiring, public."},
		"fault":{"type":"string","enum":["","none","down","overloaded","budget_below"]}}}`)
)

// explainArgs —— the turn to ask about.
type explainArgs struct {
	ProviderID string `json:"provider_id"`
	Model      string `json:"model"`
	Role       string `json:"role"`
	Fault      string `json:"fault"`
}

// explainOut —— one decision. rule -1 = the default rule.
type explainOut struct {
	ProviderID string `json:"provider_id"`
	Model      string `json:"model"`
	Reason     string `json:"reason"`
	Rule       int    `json:"rule"`
	Hold       bool   `json:"hold"`
	Cautious   bool   `json:"cautious"`
	Degraded   bool   `json:"degraded"`
}

func getFallback(d usecase.ProvidersDeps) fp.Invoke {
	return func(ctx context.Context, ownerID string, _ json.RawMessage) (json.RawMessage, error) {
		p, err := usecase.FallbackPolicy(ctx, d, ownerID)
		if err != nil {
			return nil, fp.OpErr("fallback policy", err)
		}
		return json.Marshal(p)
	}
}

func setFallback(d usecase.ProvidersDeps) fp.Invoke {
	return func(ctx context.Context, ownerID string, raw json.RawMessage) (json.RawMessage, error) {
		var p entity.FallbackPolicy
		if err := json.Unmarshal(raw, &p); err != nil {
			return nil, fp.BadInput("invalid arguments: " + err.Error())
		}
		if err := usecase.SetFallbackPolicy(ctx, d, ownerID, &p); err != nil {
			return nil, fallbackErr(err)
		}
		return json.Marshal(p)
	}
}

func explainFallback(d usecase.ProvidersDeps) fp.Invoke {
	return func(ctx context.Context, ownerID string, raw json.RawMessage) (json.RawMessage, error) {
		var a explainArgs
		if err := json.Unmarshal(raw, &a); err != nil {
			return nil, fp.BadInput("invalid arguments: " + err.Error())
		}
		dec, err := usecase.RouteTurn(ctx, d, ownerID, &usecase.FallbackInput{
			ProviderID: a.ProviderID, Model: a.Model, Role: a.Role, Fault: a.Fault,
		})
		if err != nil {
			return nil, fallbackErr(err)
		}
		t := &dec.Target
		return json.Marshal(explainOut{
			ProviderID: t.ProviderID, Model: t.Model, Reason: dec.Reason, Rule: t.Rule,
			Hold: t.Hold, Cautious: t.Cautious, Degraded: dec.Degraded,
		})
	}
}

func fallbackErr(err error) error {
	if usecase.FallbackErr(err) {
		return fp.BadInput(err.Error())
	}
	return fp.OpErr("fallback", err)
}
