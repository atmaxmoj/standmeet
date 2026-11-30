// HelpTip — a small "?" the owner clicks to read one plain-language line about a control.
// The blocks panel leaned on internal words (block / group / attach) with no explanation; this
// is the explanation, inline, without sending the owner to a doc. testids: `help-<id>` (button) and
// `help-<id>-text` (the line).
//
// The line is a native popover="auto" opened by the button (popovertarget): Esc and a tap outside
// close it, and it sits on the top layer (MWG dialog, css-layout §5). The button's name is short,
// "about <term>"; the line is its description (aria-describedby), not its name. Callers used to pass
// the whole sentence as `label`, so the button's name was the sentence. `label` still works: it is
// the line's text when `text` is empty.

'use client';

import { useId } from 'react';
import { useTranslations } from 'next-intl';

// Which way the line opens from the mark (anchor positioning, grid-shell.css). A mark at the end of
// a line (the last column) opens leftward, or the 256px line runs off the window.
const OPENS: Record<'right' | 'left', string> = { right: 'sm-helptip-right', left: 'sm-helptip-left' };

// buttonName —— "about {term}". `term` is required: when it was optional, 0 of 5 callers passed
// it and every button was named just "help". An empty term still falls back to "help".
function buttonName(t: (key: string, values?: Record<string, string>) => string, term: string): string {
  return term ? t('about', { term }) : t('help');
}

export function HelpTip({ id, text, label, term, opens = 'right' }: {
  id: string; text: string; label?: string; term: string; opens?: 'right' | 'left';
}) {
  const t = useTranslations('adminShell.helpTip');
  const tipId = useId();
  return (
    <span className="relative inline-block align-middle">
      {/* The hit area is the button (44px on touch, sm-hit); the 16px ring is only its glyph. */}
      <button
        type="button"
        data-testid={`help-${id}`}
        aria-label={buttonName(t, term)}
        aria-describedby={tipId}
        popoverTarget={tipId}
        className="group sm-hit min-w-6 ml-1 inline-flex items-center justify-center"
      >
        <span
          aria-hidden="true"
          className="inline-flex h-4 w-4 items-center justify-center rounded-full border
            border-(--color-muted) text-meta text-(--color-muted)
            group-hover:border-(--color-ink) group-hover:text-(--color-ink)"
        >
          ?
        </span>
      </button>
      {/* No display utility here: the UA's [popover]:not(:popover-open) { display: none } must win. */}
      <span
        id={tipId}
        popover="auto"
        data-testid={`help-${id}-text`}
        className={`sm-helptip-tip ${OPENS[opens]} rounded border border-(--color-rule)
          bg-(--color-surface) p-2 text-left text-meta font-normal normal-case
          text-(--color-ink) shadow-md`}
      >
        {text || label}
      </span>
    </span>
  );
}
