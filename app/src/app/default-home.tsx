// default-home.tsx — the clean default homepage served when the owner has NOT published their own
// `home` microsite. Rendered from CURRENT code (SDK widgets), so it always tracks the release and
// never goes stale — unlike the old approach that materialized a starter template into the owner's
// storage at claim and froze it (Q1, docs/design/homepage-serve-on-empty.md).
//
// Two faces, because a newcomer must see at once whether they can ask (R1, R4):
//   · open  —— anyone can ask: one sentence on what answers here, the ask box, then what is readable;
//   · codes —— only people with a code can ask: say so first, give the two ways forward (I have a
//     code / ask for one), then everything that is still open to everyone. No ask box that would
//     only bounce the question to another page.
// Which face is read after mount from who can ask with no code (useAskTier: the root layout's page
// metas, the same ones the chat itself reads): open and key both get the ask box (on key it asks for
// the visitor's own AI key), code gets the codes face. Before that only the name line shows, so
// neither face flashes.

'use client';

import { useEffect, useState, type ReactElement } from 'react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';

import { AgentWidget, CorpusWidget, GateWidget, PageNavWidget, Posts } from '@standmeet/sdk';
import { keyStorageAvailable } from '@standmeet/sdk-core';

import { ConsentBanner } from '@/components/monitor/ConsentBanner';
import { SiteTopBar } from '@/components/page/SiteTopBar';
import type { AskTier } from '@/lib/visitor/ask-tier';
import { useAskTier } from '@/lib/visitor/use-ask-tier';

type Face = 'unknown' | 'open' | 'codes';

const FACE_FOR: Record<AskTier, Face> = { open: 'open', key: 'open', code: 'codes' };

// The open face's title follows the tier: on key a no-code visitor asks with their own AI key, so
// the title says so instead of promising an answer the owner's AI will not give.
// Where this browser cannot hold a key (plain http), the key face cannot ask at all: its title says
// what the page still offers, and the SDK's ask box says why below it.
type OpenTitle = 'openTitle' | 'keyTitle' | 'insecureTitle';
const TITLE_FOR: Record<AskTier, OpenTitle> = { open: 'openTitle', key: 'keyTitle', code: 'openTitle' };
const TITLE_NO_STORE: Record<AskTier, OpenTitle> = { open: 'openTitle', key: 'insecureTitle', code: 'openTitle' };

function useFace(): { face: Face; title: OpenTitle } {
  const tier = useAskTier();
  const titles = useCanStore() ? TITLE_FOR : TITLE_NO_STORE;
  return tier === null ? { face: 'unknown', title: 'openTitle' } : { face: FACE_FOR[tier], title: titles[tier] };
}

// useCanStore —— keyStorageAvailable() read after mount (true during SSR and the first render).
function useCanStore(): boolean {
  const [can, setCan] = useState(true);
  useEffect(() => { setCan(keyStorageAvailable()); }, []);
  return can;
}

// Per face: the reading list's heading, and whether the "with a code" block follows (the codes face
// already says how to get a code at the top).
const READ_HEADING: Record<Face, 'readHeading' | 'openHeading'> = {
  unknown: 'readHeading', open: 'readHeading', codes: 'openHeading',
};
const GATE_BLOCK: Record<Face, ReactElement | null> = {
  unknown: null, open: <section className="mt-16"><GateWidget /></section>, codes: null,
};

export function DefaultHome({ name, handle }: { name: string; handle: string }) {
  const { face, title } = useFace();
  const t = useTranslations('page.home');
  const who = name || handle;
  return (
    <>
    <SiteTopBar handle={handle} section="home" />
    <main data-testid="default-home" data-face={face} className="sm-span-6 min-h-screen">
      <section className="pt-16 md:pt-24">
        <FaceHead face={face} who={who} title={title} />
      </section>
      <section className="mt-16">
        <CorpusWidget heading={t(READ_HEADING[face])} limit={6} />
      </section>
      <section className="mt-16">
        <Posts heading={t('lately')} quietWhenEmpty />
      </section>
      {GATE_BLOCK[face]}
      <section className="mt-16 pb-24">
        <PageNavWidget exclude="home" />
      </section>
    </main>
    {/* Consent last: stuck to the window's bottom, and at the page's end in its own space. */}
    <ConsentBanner />
    </>
  );
}

const HEADS: Record<Face, (who: string, title: OpenTitle) => ReactElement | null> = {
  unknown: () => null,
  open: (who, title) => <OpenHead who={who} title={title} />,
  codes: (who) => <CodesHead who={who} />,
};

function FaceHead({ face, who, title }: { face: Face; who: string; title: OpenTitle }) {
  return HEADS[face](who, title);
}

// OpenHead —— anyone can ask: what answers here (and that it says when it does not know), then the
// box. The answer's honesty line is the newcomer's reason to trust it enough to try.
function OpenHead({ who, title }: { who: string; title: OpenTitle }) {
  const t = useTranslations('page.home');
  return (
    <div data-testid="home-open">
      <h1 className="font-serif text-display text-(--color-ink) font-normal text-balance">
        {t(title, { who })}
      </h1>
      <p className="font-serif text-body text-(--color-muted) mt-3">{t('openSub', { who: who.split(' ')[0] ?? who })}</p>
      {/* A visitor who already has a code looks for its door on the first screen, not under the
          reading list (it sat at y 912 / 1143). Small and plain: the ask box below stays the main action. */}
      <p className="mt-2 mb-8">
        <Link href="/gate" className="sm-hit inline-flex items-center mono text-meta tracking-[0.14em] uppercase text-(--color-ink) underline underline-offset-4 hover:decoration-2">
          <span data-testid="home-have-code" className="sm-g-next">{t('haveCode')}</span>
        </Link>
      </p>
      {/* No example questions: a visitor with no code has no source of them. */}
      <AgentWidget />
    </div>
  );
}

// CodesHead —— only people with a code can ask: the cause first (R4), then the two ways forward,
// each one control. Reading needs nothing: that is said here, and the list follows below.
function CodesHead({ who }: { who: string }) {
  const t = useTranslations('page.home');
  return (
    <div data-testid="home-codes">
      <h1 className="font-serif text-display text-(--color-ink) font-normal text-balance">
        {t('codesTitle', { who })}
      </h1>
      <p className="font-serif text-body text-(--color-muted) mt-3">{t('codesSub', { who })}</p>
      <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
        {/* Most people here have no code yet: asking for one is the main button; a code-holder
            usually arrives by the code's own link. */}
        <Link href="/gate#request" className="sm-btn sm-btn-solid">
          <span data-testid="home-ask-code" className="sm-g-next">{t('askCode', { who })}</span>
        </Link>
        <Link href="/gate" className="sm-btn sm-btn-outline">
          <span data-testid="home-have-code" className="sm-g-next">{t('haveCode')}</span>
        </Link>
      </div>
      <p className="font-serif text-small text-(--color-faint) mt-4">{t('codesRead')}</p>
    </div>
  );
}
