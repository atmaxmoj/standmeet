// page_binding.go —— the choice a code's page binding carries: what happens to the page when its
// last code is revoked by the owner (owner decision 2026-12-30). Either way the page never turns
// public: a page that had a code stays closed without one.

package entity

import "errors"

// The values of access_codes.page_on_code_gone.
const (
	// PageGoesToTrash —— the default: the page goes to the trash with its last code (restorable).
	PageGoesToTrash = "trash"
	// PageStaysClosed —— the page stays in place, closed.
	PageStaysClosed = "keep"
)

// ErrBadPageOnCodeGone —— on_code_gone is neither trash nor keep.
var ErrBadPageOnCodeGone = errors.New("on_code_gone must be trash or keep")

// PageOnCodeGone —— the stored value for a caller's choice; "" is the default.
func PageOnCodeGone(choice string) (string, error) {
	switch choice {
	case "", PageGoesToTrash:
		return PageGoesToTrash, nil
	case PageStaysClosed:
		return PageStaysClosed, nil
	}
	return "", ErrBadPageOnCodeGone
}
