// mount_authed.go — the admin routes that need an owner session, in one list. Moved out of
// claim.go when that file reached the line cap: the list grows by a line per section, the claim
// handler does not.

package admin

import (
	"net/http"

	"github.com/go-chi/chi/v5"
)

// MountAuthed mounts the endpoints that need an owner session. The caller is responsible
// for wrapping this router with middleware.WithOwner first.
//
// credGuard only wraps the two credential-change routes (email / password) — see
// MountAccount. It's collected here instead of being `new`'d inside MountAccount because
// it needs redis, and redis lives at the assembly root; this is the same convention as
// MountUnauthed collecting loginGuard.
func (h *Handlers) MountAuthed(r chi.Router, credGuard func(http.Handler) http.Handler) {
	h.MountMe(r)
	r.Post("/me/logout", h.logout())
	h.MountSessions(r)
	r.Get("/csrf", h.csrfEndpoint())
	r.Route("/keypairs", func(r chi.Router) { h.MountKeypairs(r) })
	r.Route("/oauth", func(r chi.Router) { h.MountOAuth(r) })
	r.Route("/codes", func(r chi.Router) { h.MountCodes(r) })
	r.Route("/embeds", func(r chi.Router) { h.MountEmbeds(r) })
	h.MountCorpus(r)
	h.MountCorpusCRUD(r)
	h.MountConversations(r)
	h.MountSettings(r)
	h.MountDomains(r)
	h.MountSEO(r)
	h.MountAppearance(r)
	h.MountAccessRequests(r)
	h.MountAPIKeys(r)
	h.MountHandle(r)
	h.MountPublicURL(r)
	h.MountAccount(r, credGuard)
	h.MountAIProvider(r)
	h.MountProviders(r)
	h.MountMicrosites(r)
	h.MountSkills(r)
	h.MountPrompts(r)
	h.MountRoles(r)
	h.MountMCPServers(r)
	h.MountWritings(r)
	h.MountObsidian(r)
	h.MountMarketplace(r)
	// One block screen, where there were three. `frontend.md`: a supplier panel, a
	// block panel and a per-block config route were three views of one thing the
	// owner thinks of as "my plugins".
	h.MountBlocks(r)
	// The connection half of the same screen: credential form, OAuth dance,
	// activate / disconnect. Under /suppliers — `frontend.md` merges the panels,
	// not the wire, so these stay their own routes and their own op names.
	h.MountSuppliers(r)
	h.MountIPBans(r)
	h.MountMonitor(r)
	h.MountInstance(r)
}
