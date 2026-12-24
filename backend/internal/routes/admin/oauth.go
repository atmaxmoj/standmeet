// oauth.go —— /api/admin/oauth: the owner's side of OAuth on the MCP endpoint
// (docs/design/mcp-oauth-connector.md). The consent page reads a pending request and posts the
// decision; the "API · MCP" section lists the grants and revokes one.
//
// The ops are declared in the owner domain (internal/owner/ops/oauth.go), panel-only; this facade
// only decides the REST shape. The protocol endpoints a client calls are in
// routes/mcphandle/oauth.go.

package admin

import (
	"github.com/go-chi/chi/v5"

	"github.com/atmaxmoj/standmeet/internal/routes/dispatcher"
)

// OAuthAdminDeps — op source for the admin OAuth handlers.
type OAuthAdminDeps struct {
	Face *dispatcher.Face
}

// MountOAuth mounts the /api/admin/oauth subrouter.
func (h *Handlers) MountOAuth(r chi.Router) {
	face := h.OAuthAdmin.Face
	r.Get("/requests/{request_id}",
		h.dispatchOp(face, "oauth.consent_view", urlParamArgs("request_id"), jsonOK))
	r.Post("/requests/{request_id}/decision",
		h.dispatchOp(face, "oauth.consent_decide", bodyWithURLParam("request_id"), jsonOK))
	r.Get("/grants", h.dispatchOp(face, "oauth.grants_list", emptyArgs, jsonOK))
	r.Delete("/grants/{grant_id}",
		h.dispatchOp(face, "oauth.grants_revoke", urlParamArgs("grant_id"), noContent))
}
