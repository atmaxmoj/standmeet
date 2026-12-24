// oauth.go —— the owner's side of OAuth on the MCP endpoint
// (docs/design/mcp-oauth-connector.md): see a pending authorization request, decide it, list the
// grants, revoke one.
//
// Panel-only. A grant is a credential for the MCP face, so letting that face approve or revoke
// grants is circular (the same reason as keypairs.go); and consent must come from the owner's
// browser session, not from a client that is asking for power.

package ops

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	fp "github.com/atmaxmoj/standmeet/internal/infra/facadeparity"
	"github.com/atmaxmoj/standmeet/internal/owner/entity"
	"github.com/atmaxmoj/standmeet/internal/owner/usecase"
)

const oauthPanelOnly = "OAuth consent and grants: a credential surface for the MCP face"

// OAuth —— oauth.consent_view / consent_decide / grants_list / grants_revoke.
func OAuth(d usecase.OAuthDeps) []fp.Op {
	return []fp.Op{
		{
			ID:          "oauth.consent_view",
			Description: "Show a pending authorization request: client, redirect host, scopes.",
			InputSchema: oauthRequestSchema, Kind: fp.Read,
			Reach: fp.Only(oauthPanelOnly, "admin"), Invoke: consentView(d),
		},
		{
			ID: "oauth.consent_decide", Danger: fp.DangerCredential,
			Description: "Allow or deny a pending authorization request; returns the redirect.",
			InputSchema: oauthDecisionSchema, Kind: fp.Action,
			Reach: fp.Only(oauthPanelOnly, "admin"), Invoke: consentDecide(d),
		},
		{
			ID:          "oauth.grants_list",
			Description: "List the hosted apps the owner has connected (live OAuth grants).",
			InputSchema: noArgs, Kind: fp.Read,
			Reach: fp.Only(oauthPanelOnly, "admin"), Invoke: listGrants(d),
		},
		{
			ID: "oauth.grants_revoke", Danger: fp.DangerDestructive,
			Description: "Revoke a grant; its tokens stop working at once.",
			InputSchema: oauthGrantSchema, Kind: fp.Action,
			Reach: fp.Only(oauthPanelOnly, "admin"), Invoke: revokeGrant(d),
		},
	}
}

var (
	oauthRequestSchema = json.RawMessage(`{
		"type":"object","properties":{"request_id":{"type":"string"}},"required":["request_id"]
	}`)
	oauthDecisionSchema = json.RawMessage(`{
		"type":"object",
		"properties":{
			"request_id":{"type":"string"},
			"allow":{"type":"boolean"},
			"scopes":{"type":"array","items":{"type":"string"},
				"description":"The scopes to grant, out of those asked for; omitted = all."}
		},
		"required":["request_id","allow"]
	}`)
	oauthGrantSchema = json.RawMessage(`{
		"type":"object","properties":{"grant_id":{"type":"string"}},"required":["grant_id"]
	}`)
)

func consentView(d usecase.OAuthDeps) fp.Invoke {
	return func(ctx context.Context, _ string, raw json.RawMessage) (json.RawMessage, error) {
		var in usecase.ConsentDecision
		if err := json.Unmarshal(raw, &in); err != nil || in.RequestID == "" {
			return nil, fp.BadInput("request_id is required")
		}
		view, err := usecase.ConsentView(ctx, d, in.RequestID)
		if err != nil {
			return nil, oauthErr(err)
		}
		return json.Marshal(view)
	}
}

func consentDecide(d usecase.OAuthDeps) fp.Invoke {
	return func(ctx context.Context, ownerID string, raw json.RawMessage) (json.RawMessage, error) {
		var in usecase.ConsentDecision
		if err := json.Unmarshal(raw, &in); err != nil || in.RequestID == "" {
			return nil, fp.BadInput("request_id is required")
		}
		to, err := usecase.DecideConsent(ctx, d, ownerID, &in)
		if err != nil {
			return nil, oauthErr(err)
		}
		return json.Marshal(map[string]string{"redirect_to": to})
	}
}

type oauthGrantOut struct {
	LastUsedAt *string  `json:"last_used_at"`
	ID         string   `json:"id"`
	ClientName string   `json:"client_name"`
	CreatedAt  string   `json:"created_at"`
	Scopes     []string `json:"scopes"`
}

func listGrants(d usecase.OAuthDeps) fp.Invoke {
	return func(ctx context.Context, ownerID string, _ json.RawMessage) (json.RawMessage, error) {
		grants, err := usecase.ListOAuthGrants(ctx, d, ownerID)
		if err != nil {
			return nil, err
		}
		out := make([]oauthGrantOut, 0, len(grants))
		for i := range grants {
			out = append(out, grantView(&grants[i]))
		}
		return json.Marshal(out)
	}
}

func grantView(g *entity.OAuthGrant) oauthGrantOut {
	v := oauthGrantOut{
		ID: g.ID, ClientName: g.ClientName, Scopes: g.Scopes,
		CreatedAt: g.CreatedAt.Format(time.RFC3339),
	}
	if g.LastUsedAt != nil {
		s := g.LastUsedAt.Format(time.RFC3339)
		v.LastUsedAt = &s
	}
	return v
}

func revokeGrant(d usecase.OAuthDeps) fp.Invoke {
	return func(ctx context.Context, ownerID string, raw json.RawMessage) (json.RawMessage, error) {
		var in struct {
			GrantID string `json:"grant_id"`
		}
		if err := json.Unmarshal(raw, &in); err != nil || in.GrantID == "" {
			return nil, fp.BadInput("grant_id is required")
		}
		if err := usecase.RevokeOAuthGrant(ctx, d, ownerID, in.GrantID); err != nil {
			return nil, oauthErr(err)
		}
		return json.RawMessage(`{}`), nil
	}
}

// oauthErr —— the codes the panel answers with.
func oauthErr(err error) error {
	switch {
	case errors.Is(err, entity.ErrOAuthRequestGone):
		return fp.Coded(fp.NotFound("this authorization request expired or was already answered"),
			"oauth_request_gone")
	case errors.Is(err, entity.ErrOAuthGrantNotFound):
		return fp.Coded(fp.NotFound("grant not found"), "oauth_grant_not_found")
	}
	return err
}
