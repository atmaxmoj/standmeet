// ChatRoom —— the focused chat layout for coded / BYOAI visitors. Design
// source app.js ChatRoom. slim header + ChatWelcome + transcript +
// sticky ChatComposer.

'use client';

import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ChatProgress, ChatTranscript, Composer, tryVisible, useChatController, useChatRoomDerived,
  usePinToBottom, type ChatRoomDerived, type SessionMode,
} from '@standmeet/sdk';

import { ConsentBanner } from '@/components/monitor/ConsentBanner';
import { SiteNav } from '@/components/page/SiteTopBar';
import { ownerFirstName } from '@/components/visitor/owner-name';
import { SessionStrip } from '@/components/visitor/SessionStrip';
import { VisitorNamePicker } from '@/components/visitor/VisitorNamePicker';
import { presetLabel } from '@/lib/inference/preset-label';
import { useConsumeQuestionFromURL } from '@/lib/page/consume-question-url';
import { useCanBook } from '@/lib/visitor/use-can-book';
import { useDocumentTitle } from '@/lib/use-document-title';
import type { PublicOwnerView } from '@/lib/api/public';

type Props = { owner: PublicOwnerView; mode: SessionMode };

type ChatDialogs = ReturnType<typeof useChatController>['chat']['dialogs'];

// PUBLIC_HANDOFF_CODES — the owner's public AI couldn't serve this codeless turn: its gas tank is
// spent (gas_exhausted), one IP hit the daily cap (public_rate_limited), or no provider is set up
// (owner_ai_not_configured). The reader then continues on their own key via /gate's BYOAI panel.
const PUBLIC_HANDOFF_CODES = new Set([
  'gas_exhausted', 'owner_ai_not_configured', 'public_rate_limited',
]);

// usePublicExhaustionHandoff — public mode only: when the last turn failed because the owner's
// model is unavailable, send the visitor to /gate carrying the question so they can keep chatting
// on their own key. A coded/byoai turn hitting a limit is a different story the transcript tells,
// so this never fires for them.
function usePublicExhaustionHandoff(mode: SessionMode, dialogs: ChatDialogs): void {
  const router = useRouter();
  useEffect(() => {
    const target = exhaustionHandoffTarget(mode, dialogs);
    target && router.replace(target);
  }, [mode, dialogs, router]);
}

// exhaustionHandoffTarget — the /gate URL to send a spent public turn to (carrying its question),
// or '' when there's nothing to hand off.
function exhaustionHandoffTarget(mode: SessionMode, dialogs: ChatDialogs): string {
  const spent = spentPublicTurn(mode, dialogs);
  return spent ? `/gate?q=${encodeURIComponent(spent.q)}` : '';
}

// spentPublicTurn — the last dialog when it's a public turn the owner's model couldn't serve, else
// undefined (wrong mode, still pending, or a different failure the transcript already speaks).
function spentPublicTurn(mode: SessionMode, dialogs: ChatDialogs): ChatDialogs[number] | undefined {
  const last = mode === 'public' ? dialogs.at(-1) : undefined;
  return isSpentOnOwnerModel(last) ? last : undefined;
}

// isSpentOnOwnerModel — a finished turn whose error says the owner's model couldn't serve it.
function isSpentOnOwnerModel(d: ChatDialogs[number] | undefined): boolean {
  return d !== undefined && !d.pending && isHandoffCode(d.answer.errorCode);
}

function isHandoffCode(code: string | undefined): boolean {
  return PUBLIC_HANDOFF_CODES.has(code ?? '');
}

export function ChatRoom({ owner, mode }: Props) {
  const derived = useChatRoomDerived();
  const ci = useChatController(mode);
  // For a visitor who arrived with a question (a reader's ask → /?q=): on mount, go ahead and ask
  // that question (don't drop it). In public mode this runs it on the owner's model.
  useConsumeQuestionFromURL(ci.onAsk);
  // Public mode only: if the owner's model can't serve the turn (gas spent / per-IP cap / no
  // provider), fall to /gate's BYOAI panel carrying the question.
  usePublicExhaustionHandoff(mode, ci.chat.dialogs);
  const scrollRef = usePinToBottom<HTMLDivElement>(ci.chat.dialogs);
  const starters = useStarters(derived.mode);
  const tt = useTranslations('page.meta.title');
  useDocumentTitle(tt('room'));
  return (
    <div className="h-dvh flex flex-col overflow-hidden" data-testid="chatroom">
      <SessionStrip
        leading={<BrandMark handle={owner.handle} />}
        trailing={<FullPageLink />}
      />
      <VisitorNamePicker ownerName={firstName(owner)} />
      <main className="flex-1 flex flex-col min-h-0">
        <div className="sm-span-8 flex-1 flex flex-col min-h-0">
          {/* scroll area: welcome + transcript scroll here; composer stays docked */}
          {/* sm-scroll-read: reserves space on the right for the scrollbar. An
              overlay scrollbar, while showing, clips the last character of
              each line ("does a" / "should"), and this column is long serif
              prose (UX-71). */}
          <div ref={scrollRef} className="sm-scroll-read flex-1 min-h-0">
            <PhoneFootnote handle={firstName(owner)} mode={derived.mode} />
            {/* The welcome copy and the input area read the **same** showTry:
                the "way in" line refers to whether TRY renders below it.
                Computing them separately would eventually go out of sync. */}
            <ChatWelcome
              owner={owner} d={derived}
              hasDialogs={ci.chat.dialogs.length > 0}
              showTry={tryVisible(ci.chat.dialogs.length === 0, ci.ghost)}
            />
            <ChatTranscript
              dialogs={ci.chat.dialogs} onAsk={ci.onAsk}
              conversationID={ci.chat.conversationID}
              noteEvent={ci.chat.noteEvent}
            />
          </div>
          {/* docked bottom: progress + composer (+ the footnote from 640px up) stay pinned to the viewport */}
          <div className="shrink-0 bg-(--color-paper)">
            {/* The consent sheet docks here, above the composer, not above the transcript. */}
            <ConsentBanner place="docked" />
            <ChatProgress dialogs={ci.chat.dialogs} />
            <BookTimeButton who={firstName(owner)} onAsk={ci.onAsk} />
            <Composer
              autoFocus
              input={ci.input} setInput={ci.setInput} onSubmit={ci.onAsk}
              pending={ci.chat.pending} exhausted={ci.exhausted}
              showStarters={ci.chat.dialogs.length === 0}
              starters={starters}
              ghost={ci.ghost} onAcceptGhost={ci.onAcceptGhost}
              handle={owner.handle}
            />
            <ChatFootnote handle={firstName(owner)} mode={derived.mode} />
          </div>
        </div>
      </main>
    </div>
  );
}

// ── header ──────────────────────────────────────────────────
//
// This screen used to stack a full-width header **on top of** the session
// strip. Both bars were full-width, both were small mono text, and each drew
// its own live dot — one for this conversation, one for the site — adding
// up to a 68px header blocking the content (UX-53). Site identity and
// `FULL PAGE →` now hang off two slots on the session strip itself, so one
// bar says both things, and only one live dot remains (the session strip's).

// BookTimeButton —— a standing way to book, not only an offer after the right question. It asks the
// AI to book (the booking tool already answers that ask), so it adds no new path. Shown only where
// the session carries the booking tool, i.e. where the owner's calendar is connected.
function BookTimeButton({ who, onAsk }: { who: string; onAsk: (q: string) => void }) {
  const t = useTranslations('visitor.chatRoom');
  return useCanBook() ? (
    // Its own row, one spacing step (16px) above and below: clear of the answer and of the input's rule.
    <div className="flex justify-end py-4">
      <button type="button" onClick={() => onAsk(t('bookAsk', { who }))} className="sm-btn sm-btn-outline">
        <span data-testid="chat-book-time">{t('bookTime', { who })}</span>
      </button>
    </div>
  ) : null;
}

// displayName / firstName —— one naming rule on the visitor side: the full name in headings
// ("Nora Newcomer"), the first name in sentences and buttons ("Nora"). The handle is for addresses.
function displayName(owner: PublicOwnerView): string {
  return owner.full_name || owner.handle;
}

function firstName(owner: PublicOwnerView): string {
  return ownerFirstName(owner.full_name, owner.handle);
}

// sm-strip-brand / sm-strip-trailing: hooks for the phone layout (sm-mobile.css), which puts the
// brand on its own row, the site nav under it where home has it, and LEAVE + FULL PAGE on the code row.
function BrandMark({ handle }: { handle: string }) {
  const t = useTranslations('visitor.chatRoom');
  return (
    <span className="sm-strip-brand inline-flex items-baseline gap-2 mr-1">
      <span className="text-(--color-ink)">{t('brand')}</span>
      <span className="text-(--color-faint)">/</span>
      <span className="text-(--color-muted)">{handle}</span>
      <span className="sm-strip-brand-sep text-(--color-faint)">·</span>
    </span>
  );
}

// FullPageLink —— FULL PAGE, then the site bar's own right cluster (notes · essays · chat · theme ·
// language) in the same order and place as on every other visitor page. LEAVE sits just before.
function FullPageLink() {
  const t = useTranslations('visitor.chatRoom');
  return (
    <span className="sm-strip-trailing inline-flex flex-wrap items-baseline gap-x-6 gap-y-2">
      <Link href="/" className="sm-hit inline-flex items-center sm-session-strip-link">
        <span className="sm-g-next">{t('fullPage')}</span>
      </Link>
      <SiteNav />
    </span>
  );
}

// ── welcome ────────────────────────────────────────────────

// An empty session doesn't draw the rule below the welcome copy. With a
// transcript it's a "welcome copy ends here" divider; without one, it would
// pair with the rule at the top of the input area to frame the space in
// between as a **bordered empty box** — which reads not as "no content
// here yet" but as "something failed to load" (UX-72).
function ChatWelcome({ owner, d, hasDialogs, showTry }: {
  owner: PublicOwnerView; d: ReturnType<typeof useChatRoomDerived>;
  hasDialogs: boolean; showTry: boolean;
}) {
  const t = useTranslations('visitor.chatRoom');
  const handle = firstName(owner);
  // One welcome per mode. The code sentence renders only in coded mode, where a code exists.
  const welcomes: Record<ChatRoomDerived['mode'], React.ReactNode> = {
    coded: <CodedWelcome handle={handle} visitor={d.visitor} code={d.code} showTry={showTry} />,
    byoai: <ByoaiWelcome handle={handle} provider={presetLabel(d.provider)} />,
    public: <PublicWelcome handle={handle} />,
  };
  return (
    <article
      className={`pt-12 pb-12 ${hasDialogs ? 'border-b border-(--color-rule)' : ''}`}
      data-testid="chat-welcome"
    >
      {/* The room's one h1 names it; it keeps the kicker's look. */}
      <h1 className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted) mb-3">
        {t('ready', { handle: displayName(owner) })}
      </h1>
      <div className="font-serif text-body text-(--color-ink) max-w-[54ch]">
        {welcomes[d.mode]}
      </div>
    </article>
  );
}

function PublicWelcome({ handle }: { handle: string }) {
  const t = useTranslations('visitor.chatRoom');
  return (
    <>
      <p data-testid="welcome-public">{t('publicWelcome', { handle })}</p>
      <p className="mt-4">{t('publicScope', { handle })}</p>
    </>
  );
}

const accentTag = (c: React.ReactNode) => <span className="text-(--color-ink)">{c}</span>;

// CodedWelcome —— the closing sentence must describe **something that's
// actually on screen**.
//
// It used to say unconditionally "Starters below if you need a way in.",
// while the row of TRY chips collapses whenever a ghost is present (UX-35:
// two sets of suggestions on the same screen leave the visitor unable to
// tell which one relates to the last turn). So in the most common case —
// the code itself carries a suggested question → there's a ghost on the
// first turn — the welcome copy pointed at something that didn't exist,
// while the real suggestion sat right there in the input, with no text
// saying it could be taken with Tab (which is exactly what UX-34 records).
// The welcome names the person (the greeting) and the code (NORA-001) apart, and says to keep the
// code: it is how the visitor comes back.
function CodedWelcome({ handle, visitor, code, showTry }: {
  handle: string; visitor: string | null; code: string; showTry: boolean;
}) {
  const t = useTranslations('visitor.chatRoom');
  const greeting = visitor ? t('greetingNamed', { name: firstWord(visitor) }) : t('greeting');
  return (
    <>
      <p>{t.rich('codedWelcome', { greeting, handle, code, codeLabel: code, accent: accentTag })}</p>
      <p className="mt-4 font-serif text-small text-(--color-muted)" data-testid="welcome-keep-code">
        {t.rich('codedKeep', { code, accent: accentTag })}
      </p>
      <p className="mt-4">{t('codedRedaction', { handle })}</p>
      <p className="mt-4" data-testid="welcome-way-in">
        {showTry ? t('codedStarters') : <GhostHint />}
      </p>
    </>
  );
}

function firstWord(name: string): string {
  return name.split(' ')[0] ?? name;
}

// GhostHint —— a phone keyboard has no Tab (the composer hides its Tab hint below 640px too), so
// the phone line does not name it. Only one line is displayed, and read, at a time.
function GhostHint() {
  const t = useTranslations('visitor.chatRoom');
  return (
    <>
      <span className="max-sm:hidden">{t('codedGhostHint')}</span>
      <span className="sm:hidden">{t('codedGhostHintPhone')}</span>
    </>
  );
}

function ByoaiWelcome({ handle, provider }: { handle: string; provider: string }) {
  const t = useTranslations('visitor.chatRoom');
  return (
    <>
      <p>{t.rich('byoaiWelcome', { handle, provider, accent: accentTag })}</p>
      <p className="mt-4">{t('byoaiScope')}</p>
    </>
  );
}


// ── composer ───────────────────────────────────────────────
// The input itself is the SDK's one Composer (every chat surface renders it); the room supplies
// only its cold-start starters.

type StarterKey =
  | 'starterCoded1' | 'starterCoded2' | 'starterCoded3' | 'starterByoai1' | 'starterByoai2'
  | 'starterPublic1' | 'starterPublic2';

const STARTERS: Record<ChatRoomDerived['mode'], readonly StarterKey[]> = {
  coded: ['starterCoded1', 'starterCoded2', 'starterCoded3'],
  byoai: ['starterByoai1', 'starterByoai2'],
  public: ['starterPublic1', 'starterPublic2'],
};

// useStarters —— the cold-start questions in the page's language (visitor.chatRoom.starter*).
function useStarters(mode: ChatRoomDerived['mode']): string[] {
  const t = useTranslations('visitor.chatRoom');
  return STARTERS[mode].map((k) => t(k));
}

// ── footnote ───────────────────────────────────────────────
// Docked under the composer from 640px up. On a phone it cost the transcript ~100px of an 844px
// screen, so there it moves to the head of the scroll area as a one-line "how this works"
// disclosure (PhoneFootnote): the copy's own <muted> lead becomes the summary.

type MutedTag = (c: React.ReactNode) => React.ReactNode;
const MODE_TAIL: Record<string, 'footnoteCoded' | 'footnoteByoai' | 'footnotePublic' | undefined> = {
  coded: 'footnoteCoded', byoai: 'footnoteByoai', public: 'footnotePublic',
};

function FootnoteText({ handle, mode, muted }: { handle: string; mode: string; muted: MutedTag }) {
  const t = useTranslations('visitor.chatRoom');
  const tail = MODE_TAIL[mode];
  return (
    <>
      {t.rich('footnote', { handle, muted })}
      {tail && t(tail, { handle })}
    </>
  );
}

function ChatFootnote({ handle, mode }: { handle: string; mode: string }) {
  return (
    <p className="max-sm:hidden mono text-meta text-(--color-faint) mt-3 mb-12">
      <FootnoteText handle={handle} mode={mode} muted={(c) => <span className="text-(--color-muted)">{c}</span>} />
    </p>
  );
}

function PhoneFootnote({ handle, mode }: { handle: string; mode: string }) {
  return (
    <details className="sm:hidden mono text-meta text-(--color-faint) pt-4">
      <FootnoteText
        handle={handle} mode={mode}
        muted={(c) => <summary className="sm-hit inline-flex items-center text-(--color-muted) cursor-pointer"><span className="sm-g-more">{c}</span></summary>}
      />
    </details>
  );
}
