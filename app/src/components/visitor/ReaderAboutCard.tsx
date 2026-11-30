// ReaderAboutCard —— the "what this is, what you can do with it" card at
// the bottom of a reader page.
//
// **What it says must be something this visitor can actually do.** The
// card used to unconditionally say "ask follow-ups below", while the
// chat entry point (FloatingChatDock) doesn't render at all for a visitor
// with no session — an anonymous reader would read a promise that this
// very page had already falsified (UX-86).
//
// So "can they keep asking" has exactly one criterion —
// `useVisitorChatAvailable()`, read by both the dock and this card. When
// they can't, the card doesn't stay silent — it points to the path they
// can actually take: go to `/gate` and enter a code
// ([[gate-handoff-no-inline-chat]]).
//
// Both genres share this one card: wiki and output used to each have their
// own copy (with different wording, too), and once this rule is split into
// two copies, the next change only ever reaches one of them.

'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useVisitorChatAvailable } from '@standmeet/sdk';

import type { AskTier } from '@/lib/visitor/ask-tier';
import { useAskTier } from '@/lib/visitor/use-ask-tier';

// TIER_CAN_ASK —— with no code, open (the owner's AI) and key (the visitor's own key, offered by the
// reader's chat rail) can ask; code cannot; unread = not read yet.
const TIER_CAN_ASK: Record<AskTier | 'unread', boolean> = { open: true, key: true, code: false, unread: false };

// useReaderCanAsk —— "can they keep asking" = a session, OR a tier they can ask on with no code
// (useAskTier, the one rule every public page reads). Read after mount; until then the card stays
// on the gated copy, correct for SSR and for a reader with none. Without it, the card would tell a
// reader to "enter a code" while the rail beside it already answers them.
function useReaderCanAsk(): boolean {
  const hasSession = useVisitorChatAvailable();
  const tier = useAskTier();
  return hasSession || TIER_CAN_ASK[tier ?? 'unread'];
}

export function ReaderAboutCard({ genre, handle }: { genre: 'wiki' | 'output'; handle: string }) {
  const t = useTranslations('reader');
  const canAsk = useReaderCanAsk();
  return (
    <div
      data-testid="reader-about"
      // A rule above, no box: a box's padding would start the words off the column line.
      className="mt-12 pt-3 border-t border-(--color-rule)"
    >
      <div className="smallcaps mb-2">{t(`${genre}.aboutHeading`)}</div>
      <p className="font-serif text-small text-(--color-muted) m-0">
        {t(canAsk ? `${genre}.aboutBody` : `${genre}.aboutBodyGated`, { handle })}
        {!canAsk && <GateLink />}
      </p>
    </div>
  );
}

// GateLink —— gives the path they can actually take. Once the card names
// an action, it must hand over the way to do it — otherwise the reader has
// to go find the door themselves (the inverse of
// [[button-that-cannot-be-wired]]).
function GateLink() {
  const t = useTranslations('reader');
  return (
    <>
      {' '}
      <Link href="/gate" className="sm-hit inline-flex items-center text-(--color-ink) underline underline-offset-4">
        <span className="sm-g-next">{t('enterAccessCode')}</span>
      </Link>
    </>
  );
}
