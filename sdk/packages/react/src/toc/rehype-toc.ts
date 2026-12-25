// rehype-toc.ts —— `[toc]` in Markdown: the line becomes a table of contents of the ## and ### headings
// after it (docs/design/toc.md §3.2). A page that declares none is left exactly as it was.
//
// Runs after the sanitizer (which renames ids) and before KaTeX (so a formula in a title is still
// its source, and is drawn in the list as well as in the heading).

import type { ComponentType } from 'react';

import { headingId, unusedId } from './heading-id.js';
import { TocBack, TocEntry, TocNav } from './TocNav.js';

interface HNode {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: HNode[];
}

// TOC_COMPONENTS —— the elements this plugin writes, for react-markdown's `components`. They are not
// HTML elements, so its type does not list them.
export const TOC_COMPONENTS = {
  'smt-nav': TocNav, 'smt-entry': TocEntry, 'smt-back': TocBack,
} as unknown as Record<string, ComponentType>;

// rehypeToc —— draws each declared list. `draw: false` only takes the line out (a chat answer, a post).
export function rehypeToc({ draw = true }: { draw?: boolean } = {}) {
  return (tree: HNode): void => { visit(tree, draw, new Set()); };
}

function visit(parent: HNode, draw: boolean, taken: Set<string>): void {
  if (parent.children === undefined) return;
  parent.children = parent.children.flatMap(splitAtMark);
  // Siblings only: a bilingual note keeps each language in a block of its own.
  parent.children.forEach((node, at) => {
    if (draw && node.tagName === 'smt-nav') fill(node, parent.children!.slice(at + 1).filter(isSection), taken);
  });
  parent.children = parent.children.filter((n) => n.tagName !== 'smt-nav' || n.children!.length > 0);
  parent.children.forEach((node) => { visit(node, draw, taken); });
}

const isSection = (n: HNode): boolean => n.tagName === 'h2' || n.tagName === 'h3';

function fill(nav: HNode, sections: HNode[], taken: Set<string>): void {
  const toc = unusedId('toc', taken);
  nav.properties = { id: toc, count: sections.length };
  nav.children = sections.map((h) => entryOf(h, taken));
  sections.forEach((h) => {
    h.children = [...h.children!, element('smt-back', { toc })];
  });
}

function entryOf(heading: HNode, taken: Set<string>): HNode {
  const id = headingId(textOf(heading), taken);
  heading.properties = { ...heading.properties, id, className: ['smt-heading'] };
  return element('smt-entry', { id, level: heading.tagName === 'h3' ? 3 : 2 }, unlinked(heading.children!));
}

// unlinked —— the title's own markup without its links: an entry is one link already.
function unlinked(nodes: HNode[]): HNode[] {
  return nodes.flatMap((n) => {
    const children = n.children && unlinked(n.children);
    return n.tagName === 'a' ? children! : [{ ...n, ...(children && { children }) }];
  });
}

const textOf = (n: HNode): string => n.value ?? (n.children ?? []).map(textOf).join('');

const element = (tagName: string, properties: Record<string, unknown>, children: HNode[] = []): HNode =>
  ({ type: 'element', tagName, properties, children });

const MARK = /(?:^|\n)[ \t]*\[toc\][ \t]*(?:\n|$)/i;

// splitAtMark —— a paragraph with a line holding only [toc] → what is before it, the list, what is
// after. The line needs no blank line around it.
function splitAtMark(node: HNode): HNode[] {
  if (node.tagName !== 'p') return [node];
  const children = node.children!;
  const at = children.findIndex((c, i) => c.type === 'text' && holdsMark(c.value!, i > 0, i < children.length - 1));
  if (at === -1) return [node];
  const text = children[at]!.value!;
  const mark = MARK.exec(text)!;
  const part = (rest: HNode[]): HNode[] =>
    (rest.some((n) => textOf(n).trim() !== '' || n.children?.length === 0) ? [{ ...node, children: rest }] : []);
  return [
    ...part([...children.slice(0, at), { type: 'text', value: text.slice(0, mark.index) }]),
    element('smt-nav', {}),
    ...splitAtMark({ ...node, children: [
      { type: 'text', value: text.slice(mark.index + mark[0].length) }, ...children.slice(at + 1),
    ] }).filter((n) => n.tagName !== 'p' || part(n.children!).length > 0),
  ];
}

// holdsMark —— with something else in the paragraph beside this text, the mark has a line of its own
// only where a line break stands between them.
function holdsMark(text: string, hasBefore: boolean, hasAfter: boolean): boolean {
  const found = MARK.exec(text)?.[0];
  return found !== undefined
    && (!hasBefore || found.startsWith('\n')) && (!hasAfter || found.endsWith('\n'));
}
