// text_patch.go — reading and changing a long text in parts: outline, one section, a patch.
//
// A hosted model cannot put a whole long text in one tool call (its own limit on one argument is
// about 64 KB). It reads the outline, reads the section it needs, and sends only what changes;
// the instance merges the change into the stored text (usecase/text_patch.go).
//
// One flow serves a corpus entry and a writing. A patch is the same write as an update: it goes
// through the pane check and the owner's writing rules, and it keeps every field it does not
// name. The version a patch must carry is a short hash of the text, so a client that read an
// older text cannot overwrite a newer one.

package ops

import (
	"context"
	"encoding/json"

	"github.com/atmaxmoj/standmeet/internal/corpus/usecase"
	fp "github.com/atmaxmoj/standmeet/internal/infra/facadeparity"
)

// patchReach — why these operations are on the MCP face only.
const patchReach = "a client that cannot send a whole long text in one call sends one part; " +
	"the panel's editor holds the whole text"

// textEntry — the text of one stored entry: what a version is the hash of.
type textEntry struct {
	Title   string
	Excerpt string
	Body    string
}

func (t textEntry) version() string { return usecase.TextVersion(t.Title, t.Excerpt, t.Body) }

// patchable — one stored entry a patch can change, whatever table it is in.
type patchable interface {
	entryID() string
	text() textEntry
	// gate — the checks of a write of this entry with a new body; nothing is written.
	gate(ctx context.Context, body string) (*ruleGate, error)
	// write — store the new body; every other field stays as it is.
	write(ctx context.Context, body string) error
}

// loadPatchable — read the entry the arguments name.
type loadPatchable func(ctx context.Context, ownerID string, raw json.RawMessage) (patchable, error)

type outlineOut struct {
	Version string                `json:"version"`
	Title   string                `json:"title"`
	Langs   []usecase.LangOutline `json:"langs"`
	Bytes   int                   `json:"bytes"`
}

func outlineInvoke(load loadPatchable) fp.Invoke {
	return func(ctx context.Context, ownerID string, raw json.RawMessage) (json.RawMessage, error) {
		target, err := load(ctx, ownerID, raw)
		if err != nil {
			return nil, err
		}
		t := target.text()
		return json.Marshal(outlineOut{
			Version: t.version(), Title: t.Title, Bytes: len(t.Body),
			Langs: usecase.TextOutline(t.Body),
		})
	}
}

type sectionArgs struct {
	Lang       string `json:"lang"`
	Heading    string `json:"heading"`
	Occurrence int    `json:"occurrence"`
}

type sectionOut struct {
	Version string `json:"version"`
	Body    string `json:"body"`
}

func sectionInvoke(load loadPatchable) fp.Invoke {
	return func(ctx context.Context, ownerID string, raw json.RawMessage) (json.RawMessage, error) {
		return readSection(ctx, load, ownerID, raw)
	}
}

func readSection(
	ctx context.Context, load loadPatchable, ownerID string, raw json.RawMessage,
) (json.RawMessage, error) {
	var in sectionArgs
	if err := json.Unmarshal(raw, &in); err != nil {
		return nil, fp.BadInput("invalid arguments: " + err.Error())
	}
	target, err := load(ctx, ownerID, raw)
	if err != nil {
		return nil, err
	}
	t := target.text()
	body, serr := usecase.TextSection(t.Body, in.Lang, in.Heading, in.Occurrence)
	if serr != nil {
		return nil, fp.BadInput(serr.Error())
	}
	return json.Marshal(sectionOut{Version: t.version(), Body: body})
}

type patchArgs struct {
	BaseVersion string            `json:"base_version"`
	Ops         []usecase.PatchOp `json:"ops"`
	DryRun      bool              `json:"dry_run"`
}

// patchReceipt — what a patch answers: small, and never the text.
type patchReceipt struct {
	Rules   *usecase.RulesReceipt `json:"rules,omitempty"`
	Version string                `json:"version"`
	Changed []usecase.PatchChange `json:"changed"`
	Bytes   int                   `json:"bytes"`
	DryRun  bool                  `json:"dry_run,omitempty"`
}

// patchPlan — a patch that passed every check and is not written yet.
type patchPlan struct {
	target  patchable
	gate    *ruleGate
	body    string
	changes []usecase.PatchChange
	dry     bool
}

func (p *patchPlan) receipt(t textEntry, rules *usecase.RulesReceipt) patchReceipt {
	return patchReceipt{
		Version: t.version(), Bytes: len(t.Body), Changed: p.changes, Rules: rules, DryRun: p.dry,
	}
}

func patchInvoke(load loadPatchable) fp.Invoke {
	return func(ctx context.Context, ownerID string, raw json.RawMessage) (json.RawMessage, error) {
		return runPatch(ctx, load, ownerID, raw)
	}
}

// runPatch — plan, then write. The version in the receipt is read back from the store, so it is
// the version the next patch must carry.
func runPatch(
	ctx context.Context, load loadPatchable, ownerID string, raw json.RawMessage,
) (json.RawMessage, error) {
	plan, err := planPatch(ctx, load, ownerID, raw)
	if err != nil {
		return nil, err
	}
	if plan.dry {
		would := plan.target.text()
		would.Body = plan.body
		return json.Marshal(plan.receipt(would, &plan.gate.receipt))
	}
	if werr := plan.target.write(ctx, plan.body); werr != nil {
		return nil, werr
	}
	after, lerr := load(ctx, ownerID, raw)
	if lerr != nil {
		return nil, lerr
	}
	rules := plan.gate.stored(ctx, plan.target.entryID())
	return json.Marshal(plan.receipt(after.text(), rules))
}

// planPatch — everything before the write: the arguments, the entry, the version, the
// operations, the gates.
func planPatch(
	ctx context.Context, load loadPatchable, ownerID string, raw json.RawMessage,
) (*patchPlan, error) {
	in, perr := decodePatch(raw)
	if perr != nil {
		return nil, perr
	}
	target, lerr := load(ctx, ownerID, raw)
	if lerr != nil {
		return nil, lerr
	}
	done, aerr := patchedBody(target.text(), &in)
	if aerr != nil {
		return nil, aerr
	}
	gate, gerr := target.gate(ctx, done.Body)
	if gerr != nil {
		return nil, gerr
	}
	return &patchPlan{
		target: target, gate: gate, body: done.Body, changes: done.Changes, dry: in.DryRun,
	}, nil
}

func decodePatch(raw json.RawMessage) (patchArgs, error) {
	var in patchArgs
	if err := json.Unmarshal(raw, &in); err != nil {
		return in, fp.BadInput("invalid arguments: " + err.Error())
	}
	return in, fp.RequireArgs([2]string{"base_version", in.BaseVersion})
}

// patchedBody — the body with the operations applied, when the client read the current text.
func patchedBody(cur textEntry, in *patchArgs) (usecase.Patched, error) {
	if now := cur.version(); now != in.BaseVersion {
		return usecase.Patched{}, fp.Coded(fp.Conflict(
			"this text changed after you read it. its version is now "+now+
				". read the part you change again, then send the patch with base_version "+now,
		), "stale_version")
	}
	done, err := usecase.ApplyTextPatch(cur.Body, in.Ops)
	if err != nil {
		return usecase.Patched{}, fp.BadInput(err.Error() + ". nothing was written")
	}
	return done, nil
}

// longTextHint — the sentence a whole-text tool ends its description with; the tool's own patch
// operation follows it. A client may drop the server instructions, so the tool says it too.
const longTextHint = "Do not send a long text whole: your client limits the size of one " +
	"argument. Send the first part here, then add or change sections with "

const patchDescription = "Change parts of a stored text and send only those parts. Use it in " +
	"place of a whole-text update when the text is long. Each operation names its language " +
	"pane with lang (leave lang out for a text with no panes) and gives text without the pane " +
	"prefixes. replace_text: old must be in that language's text one time. replace_section, " +
	"insert_section and delete_section address a section by its heading. All operations of " +
	"one call apply, or none does. base_version is the version you read (get, outline or the " +
	"last receipt); a text that changed since is refused with its current version. The " +
	"answer is small: the new version, what changed, the size, and the findings of the " +
	"owner's writing rules. dry_run checks and writes nothing."

const (
	sectionProps = `
		"lang":{"type":"string",
			"description":"Language pane; omit when the text has no panes."},
		"heading":{"type":"string",
			"description":"The heading's words, without the # marks."},
		"occurrence":{"type":"integer",
			"description":"Which one, when the heading is there more than once (1 = first)."}`
	patchProps = `
		"base_version":{"type":"string","description":"The version you read."},
		"dry_run":{"type":"boolean","description":"Check and report; write nothing."},
		"ops":{"type":"array","minItems":1,"items":{"type":"object","properties":{
			"op":{"type":"string","enum":[
				"replace_text","replace_section","insert_section","delete_section"]},
			"lang":{"type":"string",
				"description":"Language pane; omit when the text has no panes."},
			"old":{"type":"string",
				"description":"replace_text: the text to replace, found one time."},
			"new":{"type":"string",
				"description":"replace_text: the text that takes its place."},
			"heading":{"type":"string",
				"description":"replace_section / delete_section: the section."},
			"after":{"type":"string",
				"description":"insert_section: the section to insert after; omit = the end."},
			"body":{"type":"string",
				"description":"replace_section / insert_section: the section, heading first."},
			"occurrence":{"type":"integer",
				"description":"Which one, when a heading is there more than once."}
		},"required":["op"]}}`
	// The fields that name the entry, per family, and which of them are required.
	corpusIDProps = `
		"genre":{"type":"string","description":"'raw' | 'wiki' | 'output' | 'subjectivity'."},
		"id":{"type":"string","description":"Entry id."},`
	corpusIDRequired  = `"genre","id"`
	writingIDProps    = `"writing_id":{"type":"string","description":"Writing id."},`
	writingIDRequired = `"writing_id"`
)

// corpusPatchSchema / writingPatchSchema — the fields that name the entry plus the operation's
// own properties.
func corpusPatchSchema(props string) json.RawMessage {
	return json.RawMessage(`{"type":"object","properties":{` + corpusIDProps + props +
		`},"required":[` + corpusIDRequired + `]}`)
}

func writingPatchSchema(props string) json.RawMessage {
	return json.RawMessage(`{"type":"object","properties":{` + writingIDProps + props +
		`},"required":[` + writingIDRequired + `]}`)
}
