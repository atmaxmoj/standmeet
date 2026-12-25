// Doc.tsx —— a microsite's document: <Doc> collects the <Section>s and <Sub>s inside it, and <Toc />
// lists them where the author put it (docs/design/toc.md §3.1).
//
// The list has to be in the HTML the build writes, and it stands above the sections it lists. So the
// build renders the page twice (builder/template/src/entry-server.tsx), as LaTeX does: the first pass
// collects, the second one writes. The browser then takes its first list from that HTML, so it
// hydrates to the same page, and from then on reads its own headings.

'use client';

import {
  createContext, useCallback, useContext, useId, useLayoutEffect, useMemo, useRef, useState,
  type ReactElement, type ReactNode,
} from 'react';

import { headingId } from './heading-id.js';
import { TocBack, TocEntry, TocNav } from './TocNav.js';

// ponytail: one <Doc> per page, so one id. Number it if a page ever needs two.
const TOC_ID = 'toc';

interface Entry { id: string; text: string; level: number }

interface Registry {
  entries: readonly Entry[];
  // idOf —— the section's id, the same on every render of that section.
  idOf: (section: string, title: string) => string;
  // note —— the build's collecting pass; nothing in a browser.
  note: (entry: Entry) => void;
  // changed / gone —— the browser reads the headings again.
  changed: () => void;
  gone: (section: string) => void;
}

const DocContext = createContext<Registry | null>(null);

const isBuild = typeof document === 'undefined';
// lastPass —— the build only: what each <Doc> collected on the render before this one.
const lastPass = new Map<string, Entry[]>();

function firstEntries(doc: string): readonly Entry[] {
  if (isBuild) return lastPass.get(doc) ?? [];
  return [...document.querySelectorAll<HTMLElement>(`#${TOC_ID} .smt-entry`)].map((li) => ({
    id: li.querySelector('a')!.getAttribute('href')!.slice(1),
    text: li.textContent ?? '',
    level: Number(li.dataset['level']),
  }));
}

function readHeadings(root: HTMLElement): Entry[] {
  return [...root.querySelectorAll<HTMLElement>('[data-toc]')].map((h) => ({
    id: h.id, text: h.dataset['toc']!, level: h.tagName === 'H3' ? 3 : 2,
  }));
}

export interface DocProps { readonly children?: ReactNode; readonly className?: string }

export function Doc({ children, className = '' }: DocProps): ReactElement {
  const key = useId();
  const root = useRef<HTMLDivElement>(null);
  const [ids] = useState(() => new Map<string, { title: string; id: string }>());
  const [entries, setEntries] = useState(() => firstEntries(key));
  const [collected] = useState<Entry[]>(() => []);
  if (isBuild) lastPass.set(key, collected);

  const changed = useCallback(() => {
    if (root.current === null) return;
    const now = readHeadings(root.current);
    setEntries((was) => (JSON.stringify(was) === JSON.stringify(now) ? was : now));
  }, []);
  // On mount: a section's own effect runs before this ref is set.
  useLayoutEffect(changed, [changed]);

  const registry = useMemo<Registry>(() => ({
    entries,
    changed,
    idOf: (section, title) => {
      const known = ids.get(section);
      if (known?.title === title) return known.id;
      ids.delete(section);
      const id = headingId(title, new Set([...ids.values()].map((s) => s.id)));
      ids.set(section, { title, id });
      return id;
    },
    note: (entry) => { if (isBuild) collected.push(entry); },
    // After this commit: the heading is still in the page while its cleanup runs.
    gone: (section) => { ids.delete(section); queueMicrotask(changed); },
  }), [entries, changed, ids, collected]);

  return (
    <DocContext.Provider value={registry}>
      <div ref={root} className={`smt-doc ${className}`.trim()}>{children}</div>
    </DocContext.Provider>
  );
}

// Toc —— the declaration, and where the list goes. Outside a <Doc> there is nothing to list.
export function Toc(): ReactElement | null {
  const entries = useContext(DocContext)?.entries ?? [];
  return entries.length === 0 ? null : (
    <TocNav id={TOC_ID} count={entries.length}>
      {entries.map((e) => <TocEntry key={e.id} id={e.id} level={e.level}>{e.text}</TocEntry>)}
    </TocNav>
  );
}

export interface SectionProps {
  readonly title: string;
  readonly short?: string; // what the list shows in place of a long title
  readonly className?: string;
  readonly children?: ReactNode;
}

export function Section({ children, className, ...heading }: SectionProps): ReactElement {
  return <section className={className}><Heading as="h2" {...heading} />{children}</section>;
}

export function Sub({ children, className, ...heading }: SectionProps): ReactElement {
  return <section className={className}><Heading as="h3" {...heading} />{children}</section>;
}

function Heading({ as: H, title, short }: { as: 'h2' | 'h3'; title: string; short?: string }): ReactElement {
  const key = useId();
  const doc = useContext(DocContext);
  const text = short ?? title;
  const id = doc === null ? headingId(title, new Set()) : doc.idOf(key, title);
  doc?.note({ id, text, level: H === 'h3' ? 3 : 2 });
  const [changed, gone] = [doc?.changed, doc?.gone];
  useLayoutEffect(() => { changed?.(); }, [changed, id, text]);
  // `gone` is new whenever the list changes; only leaving the page calls it.
  const leave = useRef(gone);
  useLayoutEffect(() => { leave.current = gone; });
  useLayoutEffect(() => () => { leave.current?.(key); }, [key]);
  return (
    <H id={id} className="smt-heading" data-toc={text}>
      {title}{doc !== null && <TocBack toc={TOC_ID} />}
    </H>
  );
}
