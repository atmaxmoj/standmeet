// obsidian_rules.go — the owner's writing rules on a vault import
// (docs/design/writing-guides-and-rules.md, section 3.7).
//
// The vault is a mirror: a refused file is content the owner loses. So the import stores every
// file and reports what the rules found in it; a hard rule does not refuse here.
//
// ponytail: this reads the files as they were sent (the top folder is the genre, the file name is
// the title, the frontmatter block is dropped), not the notes as the sync stored them. The two
// agree for a plain note. Move the check into the sync core if a report ever disagrees with the
// stored note. The panel's multipart vault upload is a separate route and does not report.

package ops

import (
	"context"
	"path"
	"strings"

	"github.com/atmaxmoj/standmeet/internal/corpus/usecase"
	fp "github.com/atmaxmoj/standmeet/internal/infra/facadeparity"
	"github.com/atmaxmoj/standmeet/internal/infra/textrules"
)

// vaultFolderSurface — the surface of a file by its top folder. A folder the sync does not route
// (or routes to a genre no rule may name) has no surface and is not checked.
var vaultFolderSurface = map[string]string{
	"raw": genreRaw, "wiki": genreWiki, "output": genreOutput,
	"subjectivity": genreSubjectivity, "writings": "writing",
}

// importRuleFindings — every finding in the files of one import, each with the path of its file,
// logged as stored.
func importRuleFindings(
	ctx context.Context, deps usecase.Deps, ownerID string, files []obsidianImportFile,
) []textrules.Finding {
	out := make([]textrules.Finding, 0, len(files))
	for i := range files {
		out = append(out, fileRuleFindings(ctx, deps, ownerID, &files[i])...)
	}
	return out
}

func fileRuleFindings(
	ctx context.Context, deps usecase.Deps, ownerID string, file *obsidianImportFile,
) []textrules.Finding {
	folder, _, _ := strings.Cut(strings.TrimPrefix(file.Path, "/"), "/")
	surface, ok := vaultFolderSurface[folder]
	if !ok {
		return []textrules.Finding{}
	}
	write := usecase.RuleWrite{
		OwnerID: ownerID, Operation: "obsidian.import", Surface: surface,
		Client: fp.ClientFrom(ctx), Body: withoutFrontmatter(file.Content),
		Title: strings.TrimSuffix(path.Base(file.Path), ".md"),
	}
	res, err := usecase.CheckText(ctx, deps, &write)
	if err != nil {
		return []textrules.Finding{} // the report is extra; the import already succeeded
	}
	usecase.LogStored(ctx, deps, &write, "", res.Findings)
	for i := range res.Findings {
		res.Findings[i].Path = file.Path
	}
	return res.Findings
}

// withoutFrontmatter — the body of a vault file: a leading `---` block is metadata, not text.
// The lines are blanked, not removed, so a finding's line is a line of the file.
func withoutFrontmatter(content string) string {
	const fence, closing = "---\n", "\n---"
	rest, ok := strings.CutPrefix(content, fence)
	if !ok {
		return content
	}
	meta, body, ok := strings.Cut(rest, closing)
	if !ok {
		return content
	}
	return strings.Repeat("\n", strings.Count(fence+meta+closing, "\n")) + body
}
