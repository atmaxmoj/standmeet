// useRefocusOnChange —— a control that hides itself in place (a clear that empties its field, a
// verify that succeeds, a chip that becomes the badge) drops focus to <body>. When `key` changes
// and focus is on <body>, focus `target()` instead (MWG html.md: keep focus when the focused element
// is hidden). Not on the first render: page load also has focus on <body>.

import { useEffect, useRef } from 'react';

export function useRefocusOnChange(key: unknown, target: () => HTMLElement | null | undefined): void {
  const seen = useRef(key);
  useEffect(() => {
    const changed = seen.current !== key;
    seen.current = key;
    changed && bodyHasFocus() && focusOn(target());
  }, [key, target]);
}

function bodyHasFocus(): boolean {
  const a = document.activeElement;
  return a === null || a === document.body;
}

function focusOn(el: HTMLElement | null | undefined): void {
  el?.focus();
}
