// useActiveDescendant —— the editor-driven listbox pattern for the slash menu and the `[[` picker.
// Focus stays in the editor while ↑↓ move the pick, so the editor element itself says which list it
// controls (aria-controls) and which option is picked (aria-activedescendant). Both are set on the
// Tiptap editor DOM while the menu is mounted and removed when it closes. ProseMirror only removes
// attributes it set itself, so these survive its updates.

import { useEffect } from 'react';
import type { Editor } from '@tiptap/core';

export function useActiveDescendant(editor: Editor, listId: string, activeId: string | undefined): void {
  useEffect(() => {
    const dom = editor.view.dom;
    dom.setAttribute('aria-controls', listId);
    setOrRemove(dom, 'aria-activedescendant', activeId);
    return () => {
      dom.removeAttribute('aria-controls');
      dom.removeAttribute('aria-activedescendant');
    };
  }, [editor, listId, activeId]);
}

// optionId —— the id of option `index` in list `listId`; none when the list has no such option.
export function optionId(listId: string, index: number, count: number): string | undefined {
  return index < count ? `${listId}-${index}` : undefined;
}

function setOrRemove(el: Element, name: string, value: string | undefined): void {
  return value === undefined ? el.removeAttribute(name) : el.setAttribute(name, value);
}
