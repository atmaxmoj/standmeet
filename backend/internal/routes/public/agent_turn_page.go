// agent_turn_page.go —— the page a chat turn is asked on. The turn names it in doc_context
// (genre + path); the agent gets that page's text, read on the server, never from what the
// browser sent: a live microsite's published build, or the corpus entry the reader shows.

package public

import (
	"net/http"

	"github.com/atmaxmoj/standmeet/internal/conversation/inference"
)

// pageTextForTurn —— the text of the page the turn is asked on, when this session may open it;
// "" otherwise. The address is the browser's word, so a page closed to this session reads as no
// text and the turn runs without it: the page is context, not a precondition.
func pageTextForTurn(
	r *http.Request, h *Handlers, auth authedVisitor, req *inference.AgentTurnRequest,
) string {
	if req.DocContext == nil {
		return ""
	}
	if onMicrosite(req.DocContext) {
		return micrositeTextForTurn(r, h, auth.Token, req.DocContext)
	}
	return pageNoteForTurn(r, h, auth, req)
}

// micrositeTextForTurn —— a failure (closed, taken down, unreadable) is logged and reads as "".
func micrositeTextForTurn(
	r *http.Request, h *Handlers, visitorToken string, doc *inference.AgentDocContext,
) string {
	text, err := h.MicrositeText(r, visitorToken, doc.Path)
	if err != nil {
		h.Log.Warn("microsite page text", "slug", doc.Path, logErr, err)
		return ""
	}
	return text
}

func onMicrosite(doc *inference.AgentDocContext) bool {
	return doc != nil && doc.Genre == inference.DocGenreMicrosite
}

// pageOfTurn —— the microsite slug the turn is asked on, "" elsewhere. Page-scoped blocks act on
// it; their host op checks the session may open that page, so a forged slug reaches nothing.
func pageOfTurn(doc *inference.AgentDocContext) string {
	if !onMicrosite(doc) {
		return ""
	}
	return doc.Path
}
