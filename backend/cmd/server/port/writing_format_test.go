package port

import (
	"strings"
	"testing"

	corpus "github.com/atmaxmoj/standmeet/internal/corpus/facade"
	"github.com/atmaxmoj/standmeet/internal/owner/skills"
)

// The bundled format skill tells an agent the pane shape; the corpus refuses a write by its own
// example of that shape. The skills package imports no domain, so the text is written out there.
// This is the one place that sees both: when they differ, an agent is taught a shape the gate
// does not accept.
func TestWritingFormatSkillCarriesTheCorpusPaneExample(t *testing.T) {
	t.Parallel()
	guide, example := skills.WritingFormatBody, corpus.I18nMinimalExample
	if !strings.Contains(guide, example) {
		t.Fatalf("the writing-format skill does not hold the corpus's minimal pane example:\n%s",
			example)
	}
}
