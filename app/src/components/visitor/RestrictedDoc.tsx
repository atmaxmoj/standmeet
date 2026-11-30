// RestrictedDoc —— the client-side fallback, on the public landing page
// (wiki/output), for a non-indexed / restricted document: a code-holding
// visitor uses their session to fetch the full text through corpus_read and
// render it (if the role's ACL grants it, they can see it — this is the
// same access the AI reads and cites from). Only when there's no session /
// no permission does it fall through to the lock screen.
//
// The SSR layer only knows about published content and can't see the
// visitor's localStorage session, so this fallback has to happen on the
// client.

'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';

import { ChatMarkdown, FloatingChatDock } from '@standmeet/sdk';
import { CorpusContent } from '@/components/page/CorpusContent';
import { SessionStrip } from '@/components/visitor/SessionStrip';
import type { VisitorDoc } from '@/lib/api/public';
import { useSessionScopedDoc } from '@/lib/visitor/use-session-doc';

// chrome —— whether to render the session strip + chat dock. The output page has no layout, so it
// needs its own (default true). The wiki reader sits inside wiki/layout.tsx, which already provides
// both (the strip and ReaderChat), so it passes chrome={false} — otherwise a gated wiki entry would
// show two strips and two chat entries.
export function RestrictedDoc({ genre, slug, handle, chrome = true }: {
  genre: 'wiki' | 'output'; slug: string; handle: string; chrome?: boolean;
}) {
  const { loading, doc, hasSession } = useSessionScopedDoc(slug);
  const t = useTranslations('visitor.restrictedDoc');
  return (
    <>
      <Chrome show={chrome}><SessionStrip /></Chrome>
      <Region main={chrome}>
        {loading
          ? <Centered>{t('opening')}</Centered>
          : <Resolved genre={genre} handle={handle} doc={doc} hasSession={hasSession} />}
      </Region>
      <Chrome show={chrome}><FloatingChatDock /></Chrome>
    </>
  );
}

// Chrome —— renders the shared chrome (strip / dock) only when the host doesn't already provide it.
function Chrome({ show, children }: { show: boolean; children: React.ReactNode }) {
  return show ? <>{children}</> : null;
}

// Region —— the page's <main> when this is the page (output); a <div> inside a host that already
// has one (wiki/layout.tsx), so a page keeps exactly one main.
function Region({ main, children }: { main: boolean; children: React.ReactNode }) {
  return main ? <main className="pb-24">{children}</main> : <div className="pb-24">{children}</div>;
}

function Resolved({ genre, handle, doc, hasSession }: {
  genre: 'wiki' | 'output'; handle: string; doc: VisitorDoc | null; hasSession: boolean;
}) {
  return doc !== null
    ? <DocContent genre={genre} title={doc.title} body={doc.body} />
    : <Locked genre={genre} handle={handle} hasSession={hasSession} />;
}

// The kicker is the visitor's word for the thing (note / piece); the h1 below names it. The slug is an
// address, not a name, so it is not printed.
function DocContent({ genre, title, body }: {
  genre: string; title: string; body: string;
}) {
  const t = useTranslations('visitor.restrictedDoc');
  return (
    <article className="sm-span-6 py-16" data-testid={`${genre}-landing`}>
      <Home genre={genre} />
      <div className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted) mb-4">
        {kindWord(t, genre)}
      </div>
      <h1 className="font-serif text-hero text-(--color-ink) font-normal tracking-[-0.02em] mb-8">
        {title}
      </h1>
      <div className="reading" data-testid={`${genre}-body`}>
        <CorpusContent>
          <ChatMarkdown source={body} />
        </CorpusContent>
      </div>
    </article>
  );
}

// Locked —— this document can't be read. **The testid hangs on this
// branch**: without it, "the visitor can't see this document" could only
// be asserted by "some element doesn't exist" — and an element not
// existing is equally true when the page 404s, a component gets renamed,
// or a route breaks. That's an assertion that stays green even when the
// feature is broken. What needs asserting is "the visitor really is
// blocked at the door", and that needs a positive marker.
// Locked's two sentences aren't the same sentence — which one shows
// depends on **whether the visitor is holding a code** (F-R-6).
//
// No code: go to gate and enter one — that's a step they can actually take.
// Has a code: telling them to go enter a code again would mean redoing
// something already done — and their code is written right there on the
// same screen, in the top bar. The backend returns 404 uniformly for both
// "out of scope" and "doesn't exist" (refusing to confirm existence, which
// is correct), so this sentence has to **cover both cases** rather than
// asserting just one — picking the wrong one would be a false statement
// about the world.
function Locked({ genre, handle, hasSession }: {
  genre: string; handle: string; hasSession: boolean;
}) {
  const t = useTranslations('visitor.restrictedDoc');
  return (
    // Left-aligned on columns 4–9 like the document it stands in for: centred lines start on no
    // column line.
    <div className="sm-span-6 py-24" data-testid={`${genre}-locked`}>
      <Home genre={genre} />
      <div className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted) mb-4">
        {/* The visitor's word for it (note / piece), not the storage genre ("wiki"). */}
        {kindWord(t, genre)}
      </div>
      {/* The page's one h1: a locked page is named by what it says (styled as before). */}
      <h1 className="font-serif text-title text-(--color-ink) font-normal mb-4">
        {lockedTitle(t, genre, hasSession)}
      </h1>
      <p className="font-serif text-body text-(--color-muted) mb-8">
        {hasSession ? t('outOfScopeBody') : t('lockedBody', { handle })}
      </p>
      <GateCTA show={!hasSession} />
    </div>
  );
}

// lockedTitle —— components ban if/complexity, so the title's three-way
// branch (has-code / no-code×output / no-code×entry) is pulled out here.
function lockedTitle(
  t: (k: string, v?: Record<string, string>) => string, genre: string, hasSession: boolean,
): string {
  return hasSession ? t('outOfScopeTitle') : t('lockedTitle', { kind: kindWord(t, genre) });
}

function kindWord(t: (k: string) => string, genre: string): string {
  return genre === 'output' ? t('kindOutput') : t('kindEntry');
}

// GateCTA —— someone holding a code comes first (one step to read); someone without one can ask.
function GateCTA({ show }: { show: boolean }) {
  const t = useTranslations('visitor.restrictedDoc');
  return show ? (
    <div className="flex flex-wrap items-baseline gap-x-6 gap-y-3">
      <Link
        href="/gate"
        className="mono text-meta tracking-[0.16em] uppercase text-(--color-paper) bg-(--color-ink) px-4 py-3 sm-hit inline-flex items-center hover:bg-(--color-accent) transition-colors"
      >
        <span className="sm-g-next">{t('enterCode')}</span>
      </Link>
      <Link
        href="/gate#request"
        className="sm-hit inline-flex items-center mono text-meta tracking-[0.14em] uppercase text-(--color-ink) underline underline-offset-4 hover:decoration-2"
      >
        <span className="sm-g-next">{t('askCode')}</span>
      </Link>
    </div>
  ) : null;
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div className="sm-span-6 py-24 mono text-meta tracking-[0.16em] uppercase text-(--color-muted)">
      {children}
    </div>
  );
}

// The back link: a note goes to the notes index. A finished piece has no index (/writings lists
// essays, not outputs), so it goes home, the section the /output bar names.
const BACK_WIKI = { href: '/wiki', key: 'backWiki' };
const BACK: Record<string, { href: string; key: string }> = {
  wiki: BACK_WIKI,
  output: { href: '/', key: 'home' },
};

function Home({ genre }: { genre: string }) {
  const t = useTranslations('visitor.restrictedDoc');
  const back = BACK[genre] ?? BACK_WIKI;
  return (
    <div className="mb-8">
      <Link href={back.href} className="sm-hit inline-flex items-center mono text-meta tracking-[0.12em] text-(--color-muted) hover:text-(--color-ink) hover:underline underline-offset-4">
        <span className="sm-g-back">{t(back.key)}</span>
      </Link>
    </div>
  );
}
