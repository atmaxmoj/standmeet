// corpus_patch.go — a corpus entry as a patch target (the flow is in text_patch.go).

package ops

import (
	"context"
	"encoding/json"

	"github.com/atmaxmoj/standmeet/internal/corpus/usecase"
	fp "github.com/atmaxmoj/standmeet/internal/infra/facadeparity"
)

// corpusText — a corpus entry (raw / wiki / output / subjectivity) as a patch target.
type corpusText struct {
	deps    usecase.Deps
	item    *corpusItemOut
	ownerID string
}

func loadCorpusText(deps usecase.Deps) loadPatchable {
	return func(ctx context.Context, ownerID string, raw json.RawMessage) (patchable, error) {
		entry, err := readCorpusText(ctx, deps, ownerID, raw)
		if err != nil {
			return nil, err
		}
		return entry, nil
	}
}

func readCorpusText(
	ctx context.Context, deps usecase.Deps, ownerID string, raw json.RawMessage,
) (*corpusText, error) {
	in, perr := decodeCorpusGet(raw)
	if perr != nil {
		return nil, perr
	}
	item, err := getByGenre(ctx, deps, ownerID, in)
	if err != nil {
		return nil, corpusErr(err)
	}
	return &corpusText{deps: deps, ownerID: ownerID, item: &item}, nil
}

func (c *corpusText) entryID() string { return c.item.ID }

func (c *corpusText) text() textEntry { return textEntry{Title: c.item.Title, Body: c.item.Body} }

// update — the update that stores a new body. It names the title and the source switch because
// corpus.update replaces them when they are absent; the fields it leaves out are kept.
func (c *corpusText) update(body string) *corpusWriteArgs {
	return &corpusWriteArgs{
		Genre: c.item.Genre, ID: c.item.ID, Title: c.item.Title, Body: body,
		ShowAsSource: &c.item.ShowAsSource,
	}
}

func (c *corpusText) gate(ctx context.Context, body string) (*ruleGate, error) {
	return gatedEntry(ctx, c.deps, c.ownerID, "corpus.patch", c.update(body))
}

func (c *corpusText) write(ctx context.Context, body string) error {
	if _, err := applyCorpusUpdate(ctx, c.deps, c.ownerID, c.update(body)); err != nil {
		return corpusErr(err)
	}
	return nil
}

// textPatchOps — the three operations for a corpus entry.
func textPatchOps(deps usecase.Deps) []fp.Op {
	load := loadCorpusText(deps)
	return []fp.Op{
		{
			ID: "corpus.outline", Kind: fp.Read, Reach: fp.Only(patchReach, "mcp"),
			Description: "The parts of one corpus entry, without its text: its version, its " +
				"size, and for each language the headings of its sections with their sizes. " +
				"Use it before corpus.get on a long entry.",
			InputSchema: corpusGetSchema,
			Invoke:      outlineInvoke(load),
		},
		{
			ID: "corpus.get_section", Kind: fp.Read, Reach: fp.Only(patchReach, "mcp"),
			Description: "The text of one section of a corpus entry: from its heading to the " +
				"next heading of the same or a higher level. The text comes without the pane " +
				"prefixes.",
			InputSchema: corpusPatchSchema(sectionProps),
			Invoke:      sectionInvoke(load),
		},
		{
			ID: "corpus.patch", Kind: fp.Action, Danger: fp.DangerWrite,
			Reach:       fp.Only(patchReach, "mcp"),
			Description: patchDescription + " Tags, parent and every other field are kept.",
			InputSchema: corpusPatchSchema(patchProps),
			Invoke:      patchInvoke(load),
		},
	}
}
