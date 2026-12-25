// visitor_page_note.go —— the note, essay or finished piece the visitor is reading, handed to the
// agent with the turn.
//
// The agent used to get only its title and look the text up. Beside an 82 KB essay it read a
// damaged copy, lost it to context compaction, read it again, and four times told the owner that
// the essay does not say what it says (prod 2026-12-25). In the instruction the text needs no
// lookup, and compaction does not touch it. A microsite's page text already worked this way.

package usecase

import (
	"context"

	access "github.com/atmaxmoj/standmeet/internal/access/facade"
	corpus "github.com/atmaxmoj/standmeet/internal/corpus/facade"
	"github.com/atmaxmoj/standmeet/internal/infra/textcut"
)

// pageNoteBudget —— the most bytes of the page a turn carries: under half the window the agent
// loop compacts at (32000 tokens, about 4 bytes each), so tools still have room.
const pageNoteBudget = 48000

// PageNoteQuery —— which note, in which language, for whom. The URI and the language are the
// browser's word; the role decides.
type PageNoteQuery struct {
	Role    *access.RoleSnapshot
	OwnerID string
	URI     string
	Lang    string
}

// BuildPageNote —— the note's text in the page's language; "" when there is no such note or the
// role may not read it.
func BuildPageNote(ctx context.Context, deps *VisitorSessionDeps, q *PageNoteQuery) string {
	if deps.ProfileNotes == nil || q.Role == nil {
		return ""
	}
	body, ok := readableNote(ctx, deps.ProfileNotes, q.OwnerID, q.Role, q.URI)
	if !ok {
		return ""
	}
	return textcut.BytesMark(corpus.I18nViewFor(body, q.Lang, "", "").Body, pageNoteBudget)
}
