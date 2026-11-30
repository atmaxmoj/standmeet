// gate-client — the client part of the /gate page (split out so page.tsx can SSR-fetch the owner).
// Sentences name the owner by first name (ownerName); the handle stays only in the brand marks (top
// bar, seal). Neither drives routing.

'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { keyStorageAvailable } from '@standmeet/sdk-core';

import { SiteTopBar } from '@/components/page/SiteTopBar';
import { BYOAIPanel } from '@/components/gate/BYOAIPanel';
import { CODE_LABEL_ID, CodePanel } from '@/components/gate/CodePanel';
import { ReadPanel } from '@/components/gate/ReadPanel';
import { RequestPanel } from '@/components/gate/RequestPanel';
import { Seal } from '@/components/gate/Seal';
import { WhatsBehind } from '@/components/gate/WhatsBehind';
import { carriedQuestion } from '@/lib/gate/code-panel-logic';
import { useGate } from '@/lib/gate/use-gate';
import { Announcer } from '@/lib/ui/announce';
import { useVisitorSessionStore } from '@standmeet/sdk';
import type { MicrositeLink } from '@/lib/api/microsites';
import type { AskTier } from '@/lib/visitor/ask-tier';

// OWN_KEY_DOOR —— the own-key door is offered on open and key, not where only a code can ask.
const OWN_KEY_DOOR: Record<AskTier, boolean> = { open: true, key: true, code: false };

type Props = {
  handle: string;
  // ownerName —— the owner's first name, for every sentence on the page ("you've reached Nora").
  ownerName: string;
  canDeliverCodes: boolean;
  // askTier —— who can ask with no code (lib/visitor/ask-tier.ts). The own-key door shows only
  // where a visitor's own key is offered, the same rule the home and the notes read.
  askTier: AskTier;
  publicWiki: number;
  publicWritings: number;
  pages: readonly MicrositeLink[];
};

export function GateClient(
  { handle, ownerName, canDeliverCodes, askTier, publicWiki, publicWritings, pages }: Props,
) {
  const hook = useGate(ownerName);
  // Landing on /gate means visitor is exiting any prior session — clear it so
  // strip disappears across tabs (storage event fires for other tabs listening
  // to STORAGE_KEY).
  useClearSessionOnMount();
  return (
    <div className="min-h-screen flex flex-col">
      <SiteTopBar handle={handle} section="gate" />
      <main className="flex-1">
        <div className="sm-span-10 py-12 lg:py-16">
          <Hero handle={handle} owner={ownerName} hook={hook} canDeliverCodes={canDeliverCodes} />
          <Sep />
          {/* The doors for a visitor without a code, most common first: ask for a code, read
              what is open, then the visitor's own AI key (for the few who have one). */}
          {canDeliverCodes ? <RequestPanel handle={ownerName} hook={hook} /> : null}
          <ReadPanel publicWiki={publicWiki} publicWritings={publicWritings} pages={pages} />
          <OwnKeyDoor tier={askTier} hook={hook} handle={ownerName} />
          <WhatsBehind handle={ownerName} />
          {/* A page-level error line used to live here. It was the only error surface when the
              three doors shared one piece of state, but it sat far from each door and spoke for
              whichever one failed — now each door reports for itself (CodePanel's HintStatus /
              BYOAIError / RequestError), making this line a redundant third echo (F-G-6). */}
          <Footnote handle={ownerName} />
        </div>
      </main>
      <GateFooter handle={ownerName} />
      {/* The page's one polite region: a reason for a field that already has focus (Enter pressed
          in it) is said here, since focus does not move to read it (focusOrSay). */}
      <Announcer />
    </div>
  );
}

function OwnKeyDoor({ tier, hook, handle }: { tier: AskTier; hook: ReturnType<typeof useGate>; handle: string }) {
  return OWN_KEY_DOOR[tier] ? <BYOAIPanel hook={hook} handle={handle} /> : null;
}

function Hero({
  handle, owner, hook, canDeliverCodes,
}: { handle: string; owner: string; hook: ReturnType<typeof useGate>; canDeliverCodes: boolean }) {
  return (
    // The page block is columns 2–11 (ten tracks): the seal takes three, the words the other seven.
    <section className="grid grid-cols-1 md:grid-cols-10 gap-x-(--grid-gutter) gap-y-12 items-start">
      <div className="md:col-span-3 flex justify-center md:justify-start max-sm:hidden">
        <Seal handle={handle} />
      </div>
      <div className="md:col-span-7 min-w-0">
        <HeroBody handle={owner} hook={hook} canDeliverCodes={canDeliverCodes} />
      </div>
    </section>
  );
}

function HeroBody({
  handle, hook, canDeliverCodes,
}: { handle: string; hook: ReturnType<typeof useGate>; canDeliverCodes: boolean }) {
  const t = useTranslations('gate.hero');
  return (
    <div>
      <div className="mono text-meta tracking-[0.2em] uppercase text-(--color-muted) mb-3">
        {t('reached', { handle })}
      </div>
      <h1 className="font-serif text-(--color-ink) text-hero font-normal tracking-[-0.02em]">
        {t('headline')}<span className="text-(--color-ink)">.</span>
      </h1>
      <p className="font-serif italic text-(--color-muted) mt-4 text-lead font-[380]">
        {t('lede', { handle, note: canDeliverCodes ? t('ledeNote') : '' })}
      </p>
      <HeroQuestion />
      <div className="mt-8">
        <div id={CODE_LABEL_ID} className="mono text-meta tracking-[0.2em] uppercase text-(--color-muted) mb-3">
          {t('haveCode')}
        </div>
        <CodePanel hook={hook} handle={handle} />
      </div>
    </div>
  );
}

// HeroQuestion —— what the visitor asked before the hand-off (?q=), when this browser cannot hold a
// key (plain http): the own-key door below is a dead end then, so the question stays on the first
// screen, above the code field, instead of far down beside the reason. Read after mount (F-D-14).
function HeroQuestion() {
  const t = useTranslations('gate.byoai');
  const q = useStrandedQuestion();
  return q === '' ? null : (
    <p className="font-serif text-body text-(--color-ink) mt-4" data-testid="byoai-carried-question">
      {t('yourQuestion', { q })}
    </p>
  );
}

function useStrandedQuestion(): string {
  const [q, setQ] = useState('');
  useEffect(() => { setQ(keyStorageAvailable() ? '' : carriedQuestion()); }, []);
  return q;
}

function Sep() {
  return <div className="mt-12 pt-12 border-t border-(--color-rule)" aria-hidden="true" />;
}

// muted — rich-text tag for the "how this works" half of the footnote.
const muted = (chunks: ReactNode) => <span className="text-(--color-muted)">{chunks}</span>;

function Footnote({ handle }: { handle: string }) {
  const t = useTranslations('gate.footnote');
  return (
    <p className="mono text-meta text-(--color-faint) mt-16">
      {t.rich('text', { handle, muted })}
    </p>
  );
}

function GateFooter({ handle }: { handle: string }) {
  const t = useTranslations('gate.footer');
  return (
    <footer className="border-t border-(--color-rule)">
      <div className="sm-span-10 py-8 mono text-meta text-(--color-muted) flex flex-col md:flex-row md:items-baseline md:justify-between gap-2">
        <div>
          <span className="text-(--color-ink)">{t('brand')}</span>
          <span className="text-(--color-faint) mx-2">·</span>
          <span>{t('retrieval', { handle })}</span>
          <span className="text-(--color-faint) mx-2">·</span>
          <span>{t('byHand')}</span>
        </div>
      </div>
    </footer>
  );
}

function useClearSessionOnMount(): void {
  const clear = useVisitorSessionStore((s) => s.clear);
  useEffect(() => { clear(); }, [clear]);
}
