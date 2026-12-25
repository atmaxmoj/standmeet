// TocNav.tsx —— how a table of contents looks, on every surface (docs/design/toc.md). The microsite
// components (Doc.tsx) and the Markdown plugin (rehype-toc.ts) both render these two.
//
// One line that stays at the top of the page as it scrolls (toc.css); a tap opens the list over the
// text. Without scripts the line still opens and closes, and the links still work.

'use client';

import { useEffect, useRef, type ReactElement, type ReactNode } from 'react';

import { useT } from '../i18n.js';
import './toc.css';

export function TocNav({ id, count, children }: {
  id: string; count: number; children?: ReactNode;
}): ReactElement {
  const t = useT();
  const title = t('toc.title');
  const box = useRef<HTMLDetailsElement>(null);
  useEffect(() => closeOnLeave(box.current!), []);
  return (
    <nav id={id} className="smt-toc" aria-label={title}>
      <details ref={box}>
        <summary className="smt-line">{title}<span>{count}</span></summary>
        <ol className="smt-list">{children}</ol>
      </details>
    </nav>
  );
}

// closeOnLeave —— the open list covers the text, so a choice, a tap beside it or Escape puts it away.
function closeOnLeave(box: HTMLDetailsElement): () => void {
  // pointerdown: iOS sends no click for a tap on plain text.
  const onTap = ({ target }: PointerEvent): void => {
    if (!box.contains(target as Node)) box.open = false;
  };
  const onChoice = ({ target }: MouseEvent): void => {
    if ((target as Element).closest('a') !== null) box.open = false;
  };
  const onKey = ({ key }: KeyboardEvent): void => {
    if (key !== 'Escape' || !box.open) return;
    box.open = false;
    box.querySelector('summary')!.focus();
  };
  box.addEventListener('click', onChoice);
  document.addEventListener('pointerdown', onTap);
  document.addEventListener('keydown', onKey);
  return () => {
    box.removeEventListener('click', onChoice);
    document.removeEventListener('pointerdown', onTap);
    document.removeEventListener('keydown', onKey);
  };
}

export function TocEntry({ id, level, children }: {
  id: string; level: number; children?: ReactNode;
}): ReactElement {
  return <li className="smt-entry" data-level={level}><a href={`#${id}`}>{children}</a></li>;
}
