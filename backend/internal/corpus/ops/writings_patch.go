// writings_patch.go — a writing as a patch target (the flow is in text_patch.go).

package ops

import (
	"context"
	"encoding/json"

	"github.com/atmaxmoj/standmeet/internal/corpus/entity"
	"github.com/atmaxmoj/standmeet/internal/corpus/usecase"
	fp "github.com/atmaxmoj/standmeet/internal/infra/facadeparity"
)

// writingText — one writing and what a save of it needs.
type writingText struct {
	deps    *WritingsDeps
	ownerID string
	w       entity.Writing
}

func loadWritingText(deps *WritingsDeps) loadPatchable {
	return func(ctx context.Context, ownerID string, raw json.RawMessage) (patchable, error) {
		writing, err := readWritingText(ctx, deps, ownerID, raw)
		if err != nil {
			return nil, err
		}
		return writing, nil
	}
}

func readWritingText(
	ctx context.Context, deps *WritingsDeps, ownerID string, raw json.RawMessage,
) (*writingText, error) {
	var in struct {
		WritingID string `json:"writing_id"`
	}
	if err := json.Unmarshal(raw, &in); err != nil {
		return nil, fp.BadInput("invalid arguments: " + err.Error())
	}
	if err := fp.RequireArgs([2]string{"writing_id", in.WritingID}); err != nil {
		return nil, err
	}
	w, err := deps.Tx.Writings.GetByID(ctx, ownerID, in.WritingID)
	if err != nil {
		return nil, writingErr(err)
	}
	return &writingText{deps: deps, ownerID: ownerID, w: w}, nil
}

func (t *writingText) entryID() string { return t.w.ID() }

func (t *writingText) text() textEntry {
	return textEntry{Title: t.w.Title(), Excerpt: t.w.Excerpt(), Body: t.w.Body()}
}

// save — the save that stores a new body: every field of the writing as it is now, and the body.
// A save replaces the whole writing, so a field left out here would be lost.
func (t *writingText) save(body string) *writingCreateArgs {
	parent, _ := t.w.ParentID()
	return &writingCreateArgs{
		WritingID: t.w.ID(), Slug: t.w.Slug(), Title: t.w.Title(), Excerpt: t.w.Excerpt(),
		BodyMD:        body,
		CoverHeadline: t.w.CoverHeadline(), CoverHue: t.w.CoverHue(),
		CoverImageAssetID: t.w.CoverImageAssetID(),
		Visibility:        t.w.VisibilityMode(), LockedBody: t.w.LockedBody(),
		ParentID: parent, Tags: t.w.Tags(), CrossRefs: t.w.CrossRefs(),
		Publish: t.w.IsPublished(),
	}
}

func (t *writingText) gate(ctx context.Context, body string) (*ruleGate, error) {
	return gatedWriting(ctx, t.deps, t.ownerID, t.save(body))
}

func (t *writingText) write(ctx context.Context, body string) error {
	in := writingSaveInput(t.save(body), t.ownerID)
	if _, err := usecase.SaveWriting(ctx, t.deps.Tx, in); err != nil {
		return writingCreateErr(t.deps.Log, err)
	}
	return nil
}

// writingPatchOps — the three operations for a writing.
func writingPatchOps(deps *WritingsDeps) []fp.Op {
	load := loadWritingText(deps)
	return []fp.Op{
		{
			ID: "writings.outline", Kind: fp.Read, Reach: fp.Only(patchReach, "mcp"),
			Description: "The parts of one writing, without its text: its version, its size, " +
				"and for each language the headings of its sections with their sizes.",
			InputSchema: writingIDSchema,
			Invoke:      outlineInvoke(load),
		},
		{
			ID: "writings.get_section", Kind: fp.Read, Reach: fp.Only(patchReach, "mcp"),
			Description: "The text of one section of a writing: from its heading to the next " +
				"heading of the same or a higher level, without the pane prefixes.",
			InputSchema: writingPatchSchema(sectionProps),
			Invoke:      sectionInvoke(load),
		},
		{
			ID: "writings.patch", Kind: fp.Action, Danger: fp.DangerWrite,
			Reach: fp.Only(patchReach, "mcp"),
			Description: patchDescription + " Title, excerpt, cover, tags and the published " +
				"state are kept. To write a long new piece: create it with its first part, " +
				"then add each section with insert_section.",
			InputSchema: writingPatchSchema(patchProps),
			Invoke:      patchInvoke(load),
		},
	}
}
