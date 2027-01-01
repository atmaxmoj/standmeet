// providers.go — admin /providers: the owner's provider notebook (create/edit/delete +
// mark default).
//
// The neighboring /ai-provider talks about **the default entry** (the setup wizard,
// claim, and that old form all go through it); this file manages the notebook itself.
// Both routes write to the same table.
//
// Creating an entry carries the plaintext key, so like ai_provider.set it lives only on
// this facade; the response carries no key — the outbound type on the convergence point
// side never has that field at all.

package admin

import (
	"github.com/go-chi/chi/v5"

	"github.com/atmaxmoj/standmeet/internal/routes/dispatcher"
)

// ProvidersAdminDeps — op source for the route.
type ProvidersAdminDeps struct {
	Face *dispatcher.Face
}

// MountProviders mounts the /providers group.
func (h *Handlers) MountProviders(r chi.Router) {
	face := h.ProvidersAdmin.Face
	r.Route("/providers", func(r chi.Router) {
		// The list returns a **bare array** (the frontend's provider notebook maps it
		// directly) with no wrapper — this facade has precedent for both shapes, so it
		// picks whichever is least work for the caller.
		r.Get("/", h.dispatchOp(face, "providers.list", emptyArgs, jsonOK))
		r.Post("/", h.dispatchOp(face, "providers.create", bodyArgs, jsonCreated))
		r.Patch("/{id}",
			h.dispatchOp(face, "providers.update", bodyWithURLParam("id"), jsonOK))
		r.Delete("/{id}",
			h.dispatchOp(face, "providers.delete", urlParamArgs("id"), noContent))
		r.Post("/{id}/default",
			h.dispatchOp(face, "providers.set_default", urlParamArgs("id"), jsonOK))
		// models — "which models does this provider have". **The owner's facade carries
		// no key**: the server queries using the one already stored in the database
		// (F-R-11). The visitor route (`/api/v1/inference/models`) is the reverse — the
		// key travels with the request, because that route has no auth and the caller
		// is the key's holder.
		r.Post("/{id}/models",
			h.dispatchOp(face, "providers.list_models", urlParamArgs("id"), jsonOK))
		r.Post("/models", h.dispatchOp(face, "providers.list_models", emptyArgs, jsonOK))
		// health — "check this one now" (one one-token request), and the switch for the daily
		// check and its mail.
		r.Post("/{id}/probe", h.dispatchOp(face, "providers.probe", urlParamArgs("id"), jsonOK))
		r.Get("/alerts", h.dispatchOp(face, "provider_alerts.get", emptyArgs, jsonOK))
		r.Put("/alerts", h.dispatchOp(face, "provider_alerts.set", bodyArgs, jsonOK))
		// fallback — what a turn does when its provider cannot answer; explain is the dry run.
		r.Get("/fallback", h.dispatchOp(face, "fallback.get", emptyArgs, jsonOK))
		r.Put("/fallback", h.dispatchOp(face, "fallback.set", bodyArgs, jsonOK))
		r.Post("/fallback/explain", h.dispatchOp(face, "fallback.explain", bodyArgs, jsonOK))
		// feature→model pins: a feature (e.g. the interview cue 'screen_assistant') runs on its
		// own model, overriding the resolved provider's while reusing its key. Clear is a POST (its
		// body carries feature + optional role_id), not a DELETE-with-body.
		r.Get("/feature-models", h.dispatchOp(face, "features.list_models", emptyArgs, jsonOK))
		r.Post("/feature-models", h.dispatchOp(face, "features.set_model", bodyArgs, jsonOK))
		r.Post("/feature-models/clear",
			h.dispatchOp(face, "features.clear_model", bodyArgs, jsonOK))
	})
}
