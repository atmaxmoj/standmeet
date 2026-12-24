// corpus_errors.go —— a corpus error as the caller reads it (moved out of corpus.go for its line
// cap; nothing else changed).

package ops

import (
	"errors"

	"github.com/atmaxmoj/standmeet/internal/corpus/entity"
	"github.com/atmaxmoj/standmeet/internal/infra/apierr"
	fp "github.com/atmaxmoj/standmeet/internal/infra/facadeparity"
	"github.com/atmaxmoj/standmeet/internal/infra/paging"
)

// corpusErr —— domain sentinel → protocol-agnostic category. The code strings are an already
// shipped contract, so each one is pinned explicitly.
func corpusErr(err error) error {
	for _, c := range corpusErrClasses {
		if errors.Is(err, c.sentinel) {
			return c.as()
		}
	}
	return fp.OpErr("corpus op", err)
}

// The codes are all **already shipped** (the panel branches on raw_not_found /
// sibling_name_taken), so each one is pinned individually — before normalization, MCP just
// returned one blanket "corpus entry not found", which was the worse version.
var corpusErrClasses = []struct {
	sentinel error
	as       func() error
}{
	{apierr.ErrEmptyField, func() error { return fp.BadInput("required field is empty") }},
	{paging.ErrBadCursor, func() error { return fp.BadInput("bad cursor") }},
	{entity.ErrParentNotFound, func() error { return fp.BadInput("parent entry not found") }},
	{entity.ErrParentCycle, func() error { return fp.BadInput("parent would create a cycle") }},
	{entity.ErrSiblingSlugTaken, func() error {
		return fp.Coded(
			fp.Conflict("an entry with the same name already exists here"), "sibling_name_taken",
		)
	}},
	{entity.ErrRawNotFound, func() error {
		return fp.Coded(fp.NotFound("raw entry not found"), "raw_not_found")
	}},
	{entity.ErrWikiNotFound, func() error {
		return fp.Coded(fp.NotFound("wiki entry not found"), "wiki_not_found")
	}},
	{entity.ErrOutputNotFound, func() error {
		return fp.Coded(fp.NotFound("output entry not found"), "output_not_found")
	}},
}
