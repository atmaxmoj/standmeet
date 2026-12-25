// writings_lister_helpers.go —— the summary of a writing in corpus_search, used by pgCorpusLister.

package usecase

import "github.com/atmaxmoj/standmeet/internal/corpus/entity"

// writingRowSummary —— row summary for corpus_search: prefers excerpt, otherwise
// truncates the body.
func writingRowSummary(w *entity.Writing) string {
	if w.Excerpt() != "" {
		return Snippet(w.Excerpt())
	}
	return Snippet(w.Body())
}
