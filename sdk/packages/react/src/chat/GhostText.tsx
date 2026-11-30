// GhostText —— the presentation of the ghost: a **wrapping** overlay layer
// of text, sitting under the input box.
//
// Ghost used to be rendered through the `placeholder` attribute.
// placeholder doesn't wrap — one line, clipped at the element's width, no
// ellipsis — while ghost is model-generated prose of arbitrary length, so
// every somewhat-long one got cut off mid-sentence (F-A-25). The container
// was never the bottleneck: pressing Tab pulls the same string into the
// same box as its value, and the textarea grows, wraps, and reads in full
// on its own.
//
// So this component does exactly one thing: puts that string in a real
// element and lets it wrap like normal text. The typography must match the
// input box item-for-item (font size / line height / weight / family), or
// the caret will land on a different baseline than the ghost.
//
// aria-hidden: this is a "you could ask this" hint, not page content —
// screen-reader users get the input's own accessible name instead.

import { useChatT } from '../i18n.js';

// text accepts null (nothing to render) instead of leaving that check to
// the caller — moving the check back into the caller would add one more
// branch to ComposerForm, which is already at its complexity-3 ceiling.
// Its typography comes from .smc-ghost, the same rule as the textarea's (.smc-composer-input); the
// composer's `is-compact` shrinks both together.
// The `chat-ghost-text` element carries exactly the full ghost string, not one character more
// (`visitor-ghost-readable` asserts this verbatim): the way to take it is a separate control,
// GhostAccept, outside the cell.
// id —— GhostAccept's aria-describedby points here, so the button announces the question it takes.
export function GhostText({ text, id }: { text: string | null; id: string }) {
  return text === null ? null : (
    <div
      aria-hidden
      id={id}
      data-testid="chat-ghost-text"
      className="smc-ghost"
    >
      {text}
    </div>
  );
}

// GhostAccept —— "use this question": a real button that puts the ghost in the field, at every
// width. Tab still does the same on a keyboard (`dispatchGhostKey`), but a phone has no Tab key,
// and the old aria-hidden "↹ tab" hint was hidden there, so a touch visitor could not take the
// suggestion at all (round 25 T7). It sits on its own line under the input row, not in the cell:
// the textarea lies over the cell (is-over-ghost), and would cover a control inside it; nor does
// it ride the tail of a ghost of arbitrary length (UX-83).
// ghostId —— the GhostText element: its words are the button's description, so a screen reader
// hears which question "use this question" takes (aria-describedby reads aria-hidden targets).
export function GhostAccept({ text, onAccept, ghostId }: {
  text: string | null; onAccept: (g: string) => void; ghostId: string;
}) {
  const t = useChatT('composer');
  return text === null ? null : (
    <button
      type="button"
      aria-describedby={ghostId}
      data-testid="chat-ghost-accept-hint"
      className="smc-ghost-accept"
      onClick={() => onAccept(text)}
    >
      {t('useGhost')}
    </button>
  );
}
