// WritingArticleMarkdown —— the react-markdown component override set.
// Split out of WritingArticle to stay under the 350-line cap. All styling
// lives in WritingArticleMarkdown.module.css — this file only assembles
// elements + routes inline vs. fence code + injects external-link rel,
// and no longer carries typography numbers.
//
// The markdown body gets the styles.body class as a whole (the caller,
// WritingArticle, supplies it); descriptive selectors like `.body h1` /
// `.body p` take over font / spacing from there.
//
// Mermaid and TikZ fences use the same diagram components as the corpus
// reader; math goes through remarkMath + rehypeKatex in WritingArticle.

'use client';

import { Suspense, useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { mermaidSource, MermaidBlock, TikZBlock } from '@standmeet/sdk';
import styles from '@/components/writings/WritingArticleMarkdown.module.css';

// MermaidBlock is light; the renderer it draws with (Pele) loads lazily inside it.

export { styles as markdownStyles };

// markdownComponents —— fed to <Markdown components={...}>. WritingArticle
// already expands `standmeet-asset:<id>` URIs to https presigned URLs before
// calling react-markdown (react-markdown's default urlTransform strips
// non-standard schemes). This file only cares about element shape, not src
// resolution; all styling is taken over by module CSS descendant rules.
// XSS-safe by default (react-markdown escapes raw HTML by default).
export const markdownComponents = {
  table: Table,
  th: Th,
  code: CodeInlineOrBlock,
  a: Anchor,
  img: Img,
};

interface CodeProps { className?: string; children?: ReactNode }

// CodeInlineOrBlock —— react-markdown uses <code> for both `inline code`
// and ```fence``` blocks; a language-* className means fence context, and
// needs to be preserved so a future tool like a syntax highlighter can
// recognize it.
// Diagram fences render SVG; other code retains its language class.
const DIAGRAM_RENDERERS: Record<string, (children?: ReactNode) => ReactNode> = {
  mermaid: (children) => <MermaidCode>{children}</MermaidCode>,
  tikz: (children) => <TikZCode>{children}</TikZCode>,
};

function CodeInlineOrBlock({ className, children }: CodeProps) {
  const cls = className ?? '';
  const renderDiagram = DIAGRAM_RENDERERS[cls.replace(/^language-/, '')];
  return renderDiagram ? renderDiagram(children) : <CodeFence cls={cls}>{children}</CodeFence>;
}

function MermaidCode({ children }: { children?: ReactNode }) {
  const source = mermaidSource(children);
  return (
    <Suspense fallback={<pre data-testid="mermaid-loading">{source}</pre>}>
      <MermaidBlock source={source} />
    </Suspense>
  );
}

function TikZCode({ children }: { children?: ReactNode }) {
  const source = mermaidSource(children);
  return <TikZBlock source={source} />;
}

function CodeFence({ cls, children }: { cls: string; children?: ReactNode }) {
  return isFenceClass(cls)
    ? <code className={cls}>{children}</code>
    : <code>{children}</code>;
}

function isFenceClass(className?: string): boolean {
  return (className ?? '').startsWith('language-');
}

interface AnchorProps { href?: string; children?: ReactNode }

// Anchor —— external links force noopener noreferrer + target=_blank;
// internal links are left untouched.
function Anchor({ href, children }: AnchorProps) {
  const isExternal = !!href && /^https?:\/\//i.test(href);
  return (
    <a
      href={href}
      {...(isExternal ? { rel: 'noopener noreferrer', target: '_blank' } : {})}
    >
      {children}
    </a>
  );
}

interface ImgProps { src?: string | Blob; alt?: string }

function Img({ src, alt }: ImgProps) {
  return <img src={typeof src === 'string' ? src : undefined} alt={alt ?? ''} />;
}

// Table —— wraps a .tableWrap around it so wide tables can scroll
// horizontally (mobile); the inner <table> goes through the module CSS's
// .body table descendant selector. The wrapper is a focusable named region, so a keyboard user can
// scroll a table wider than the column with the arrow keys. A markdown table has no caption of its
// own, so the table gets a screen-reader-only one from the heading above it ("table · Pricing"),
// else just "table"; the region takes its name from that caption (MWG responsive-table).
function Table({ children }: { children?: ReactNode }) {
  const t = useTranslations('writings.article');
  const ref = useRef<HTMLDivElement | null>(null);
  const captionId = useId();
  const [heading, setHeading] = useState('');
  useEffect(() => setHeading(headingText(headingBefore(ref.current))), []);
  return (
    <div ref={ref} className={styles.tableWrap} tabIndex={0} role="region" aria-labelledby={captionId}>
      <table>
        <caption id={captionId} className="sr-only">
          {heading === '' ? t('table') : t('tableUnder', { heading })}
        </caption>
        {children}
      </table>
    </div>
  );
}

// Th —— a markdown table's header cells sit in its one header row, so each heads a column.
// react-markdown's `node` prop stays off the DOM; the rest (alignment) passes through.
function Th({ node: _node, ...rest }: ComponentProps<'th'> & { node?: unknown }) {
  return <th scope="col" {...rest} />;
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
