// TocNav.tsx —— how a table of contents looks, on every surface (docs/design/toc.md). The microsite
// components (Doc.tsx) and the Markdown plugin (rehype-toc.ts) both render these three.
//
// Narrow or wide is the stylesheet's decision (toc.css): one closed line on a phone, an open list
// with a title where there is room. No script decides it, so nothing moves after load.

'use client';

import type { ReactElement, ReactNode } from 'react';

import { useT } from '../i18n.js';
import './toc.css';

export function TocNav({ id, count, children }: {
  id: string; count: number; children?: ReactNode;
}): ReactElement {
  const t = useT();
  const title = t('toc.title');
  return (
    <nav id={id} className="smt-toc" aria-label={title}>
      <div className="smt-title" aria-hidden="true">{title}</div>
      <details className="smt-box">
        <summary className="smt-line">{title}<span className="smt-count">{count}</span></summary>
        <ol className="smt-list">{children}</ol>
      </details>
    </nav>
  );
}

export function TocEntry({ id, level, children }: {
  id: string; level: number; children?: ReactNode;
}): ReactElement {
  return <li className="smt-entry" data-level={level}><a href={`#${id}`}>{children}</a></li>;
}

// TocBack —— the way back, in the margin beside a heading; its arrow is drawn by the stylesheet, so
// it is not part of the heading's text.
export function TocBack({ toc }: { toc: string }): ReactElement {
  const t = useT();
  return <a href={`#${toc}`} className="smt-back" aria-label={t('toc.back')} />;
}
