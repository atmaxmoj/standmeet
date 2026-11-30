// BubbleToolbar —— shows a floating B / I / S / code / link popup on selection.
// Tiptap selection changes → recompute coord → follow.
//
// The link button opens LinkPanel (a labelled address field), not window.prompt.

'use client';

import { useEffect, useState, type RefObject } from 'react';
import type { Editor } from '@tiptap/core';
import { useTranslations } from 'next-intl';

import { LinkPanel } from '@/components/writings/editor/ui/LinkPanel';
import { cssVars } from '@/lib/ui/css-vars';

// Marks the toolbar so a blur whose focus lands inside it keeps it open.
const TOOLBAR_ATTR = 'data-bubble-toolbar';

// host —— the positioned box the toolbar is drawn in (WritingEditor's wrapper). The toolbar's
// coordinates are measured against it, so they hold whatever the page or the dialog has scrolled.
interface Props { editor: Editor | null; host: RefObject<HTMLElement | null> }

interface Pos { top: number; left: number; visible: boolean; below: boolean }

const hiddenPos: Pos = { top: 0, left: 0, visible: false, below: false };

// The panel is the tallest thing drawn (with its error line, ~115px) and w-72 (288px) wide.
const ROOM = 120;
const GAP = 4;
const HALF_WIDTH = 144;
// Above the selection the box grows upward from its bottom edge; below it grows downward.
const PLACE: Record<'above' | 'below', string> = {
  above: '-translate-x-1/2 -translate-y-full',
  below: '-translate-x-1/2',
};

export function BubbleToolbar({ editor, host }: Props) {
  const pos = useSelectionPos(editor, host);
  return editor && pos.visible
    ? <ToolbarBody editor={editor} pos={pos} />
    : null;
}

function useSelectionPos(editor: Editor | null, host: RefObject<HTMLElement | null>): Pos {
  const [pos, setPos] = useState<Pos>(hiddenPos);
  useEffect(() => {
    const update = () => setPos(computePos(editor, host.current));
    // Focus moving into the toolbar itself (a button, the link field) is not leaving the editor.
    const hide = ({ event }: { event: FocusEvent }) => {
      const to = event.relatedTarget;
      const inside = to instanceof Element && to.closest(`[${TOOLBAR_ATTR}]`) !== null;
      inside || setPos(hiddenPos);
    };
    editor?.on('selectionUpdate', update);
    editor?.on('blur', hide);
    return () => {
      editor?.off('selectionUpdate', update);
      editor?.off('blur', hide);
    };
  }, [editor, host]);
  return pos;
}

function computePos(editor: Editor | null, host: HTMLElement | null): Pos {
  return editor && host ? selectedPos(editor, host) : hiddenPos;
}

function selectedPos(editor: Editor, host: HTMLElement): Pos {
  return editor.state.selection.empty ? hiddenPos : selectionRectPos(editor, host);
}

// The nearest ancestor that scrolls (the dialog's body); the box must stay inside what it shows.
function scrollerOf(el: HTMLElement): Element {
  let n: HTMLElement = el;
  while (n.parentElement && !/auto|scroll/.test(getComputedStyle(n).overflowY)) n = n.parentElement;
  return n;
}

const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), hi);

// Viewport coordinates of the selection, turned into coordinates inside the host. Above the
// selection when there is room in the scroller; below it when there is not.
function selectionRectPos(editor: Editor, host: HTMLElement): Pos {
  const { from, to } = editor.state.selection;
  const start = editor.view.coordsAtPos(from);
  const end = editor.view.coordsAtPos(to);
  const at = host.getBoundingClientRect();
  const box = scrollerOf(host).getBoundingClientRect();
  const below = start.top - Math.max(0, box.top) < ROOM;
  const x = clamp((start.left + end.right) / 2, box.left + HALF_WIDTH, box.right - HALF_WIDTH);
  return {
    top: (below ? end.bottom + GAP : start.top - GAP) - at.top,
    left: x - at.left,
    visible: true,
    below,
  };
}

function ToolbarBody({ editor, pos }: { editor: Editor; pos: Pos }) {
  const [linking, setLinking] = useState(false);
  return (
    // Coordinates go through `style`, not a computed class name: a string like
    // `[--pos-top:${'${pos.top}'}px]` isn't seen by the Tailwind build scan,
    // so no CSS is generated for it, and `.sm-pos-abs` always falls back to
    // its default `top:0; left:0` — **this toolbar never actually follows
    // the selection**, it just sits at the top-left of its positioned
    // ancestor.
    <div
      data-testid="bubble-toolbar"
      // eslint-disable-next-line no-restricted-syntax -- the selection coords differ every time, only `style` can carry them
      style={cssVars({ '--pos-top': `${pos.top}px`, '--pos-left': `${pos.left}px` })}
      data-bubble-toolbar=""
      className={`sm-pos-abs sm-z-float ${PLACE[pos.below ? 'below' : 'above']}`}
    >
      {linking
        ? <LinkPanel editor={editor} onClose={() => setLinking(false)} />
        : (
          <div className="bg-(--color-ink) text-(--color-paper) flex items-baseline gap-1 px-1 py-1">
            <BoldBtn editor={editor} />
            <ItalicBtn editor={editor} />
            <StrikeBtn editor={editor} />
            <CodeBtn editor={editor} />
            <LinkBtn editor={editor} onOpen={() => setLinking(true)} />
          </div>
        )}
    </div>
  );
}

interface BtnCtx { editor: Editor }

function BoldBtn({ editor }: BtnCtx) {
  return (
    <ToolBtn id="bold" label="B" variant=""
      active={editor.isActive('bold')}
      onClick={() => editor.chain().focus().toggleBold().run()} />
  );
}
function ItalicBtn({ editor }: BtnCtx) {
  return (
    <ToolBtn id="italic" label="I" variant="italic"
      active={editor.isActive('italic')}
      onClick={() => editor.chain().focus().toggleItalic().run()} />
  );
}
function StrikeBtn({ editor }: BtnCtx) {
  return (
    <ToolBtn id="strike" label="S" variant="line-through"
      active={editor.isActive('strike')}
      onClick={() => editor.chain().focus().toggleStrike().run()} />
  );
}
function CodeBtn({ editor }: BtnCtx) {
  return (
    <ToolBtn id="code" label="</>" variant="mono text-meta"
      active={editor.isActive('code')}
      onClick={() => editor.chain().focus().toggleCode().run()} />
  );
}
// The link tool shows its word: ↗ means "opens a new tab" everywhere else (P-glyph).
function LinkBtn({ editor, onOpen }: BtnCtx & { onOpen: () => void }) {
  const t = useTranslations('adminCorpus.editorToolbar');
  return (
    <ToolBtn id="link" label={t('link')} variant="mono text-meta"
      active={editor.isActive('link')}
      onClick={onOpen} />
  );
}

// ToolBtn —— the glyph is the look; aria-label is the name ("bold", not "B"), and aria-pressed
// says whether the mark is on (the colour alone said it only to sighted users).
function ToolBtn({
  id, label, variant, active, onClick,
}: {
  id: string; label: string; variant: string; active: boolean; onClick: () => void;
}) {
  const t = useTranslations('adminCorpus.editorToolbar');
  return (
    <button
      type="button"
      data-testid={`bubble-${id}`}
      onClick={onClick}
      aria-label={t(id)}
      aria-pressed={active}
      className={`sm-hit inline-flex items-center justify-center px-2 py-1 text-small hover:bg-(--color-muted) ${active ? 'bg-(--color-accent)' : ''} ${variant}`}
    >
      {label}
    </button>
  );
}

