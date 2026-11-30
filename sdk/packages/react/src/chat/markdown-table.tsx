// markdown-table —— the GFM table inside its own horizontal scroll container (MWG responsive-table).
// A table wider than the column scrolls inside its wrapper, never the page; the wrapper is a
// focusable named region, so a keyboard user scrolls it with the arrow keys. A markdown table has no
// caption of its own, so it gets a screen-reader-only one from the heading above it
// ("table · Pricing"), else just "table"; the region takes its name from that caption.
// Its header cells sit in its one header row, so each heads a column (scope="col").
// Styles: .smc-md-table in chat-markdown.css.

'use client';

import { useEffect, useId, useRef, useState, type ComponentProps, type ReactElement } from 'react';

import { useT } from '../i18n.js';

// Only the props markdown sets are passed on (react-markdown's `node` stays off the DOM).
type MdProps<E extends 'table' | 'th'> = ComponentProps<E> & { node?: unknown };

export function MarkdownTable({ children }: MdProps<'table'>): ReactElement {
  const t = useT();
  const ref = useRef<HTMLDivElement | null>(null);
  const captionId = useId();
  const [heading, setHeading] = useState('');
  useEffect(() => { setHeading(headingText(headingBefore(ref.current))); }, []);
  return (
    <div ref={ref} className="smc-md-table" tabIndex={0} role="region" aria-labelledby={captionId}>
      <table>
        <caption id={captionId} className="smc-sr-only">
          {heading === '' ? t('md.table') : t('md.tableUnder', { heading })}
        </caption>
        {children}
      </table>
    </div>
  );
}

// style —— the column's alignment (`| :-: |`), which react-markdown sets as text-align.
export function MarkdownTh({ children, style }: MdProps<'th'>): ReactElement {
  return <th scope="col" style={style}>{children}</th>;
}

// headingBefore / headingFrom —— the nearest h1–h6 before an element among its siblings.
function headingBefore(el: Element | null): Element | null {
  return el === null ? null : headingFrom(el.previousElementSibling);
}

function headingFrom(at: Element | null): Element | null {
  return at === null || /^H[1-6]$/.test(at.tagName) ? at : headingBefore(at);
}

function headingText(h: Element | null): string {
  return (h === null ? '' : h.textContent ?? '').trim();
}
