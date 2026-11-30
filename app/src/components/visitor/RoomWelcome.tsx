// RoomWelcome —— the chat room's welcome (heading + one welcome per mode) and its cold-start starters.
// Pure: it takes what it says as props, so the room renders it from its session and the admin's
// "see it as a visitor" renders the very same thing from a code, without opening a session.

'use client';

import { useTranslations } from 'next-intl';

import { ownerFirstName } from '@/components/visitor/owner-name';
import { presetLabel } from '@/lib/inference/preset-label';

export type RoomMode = 'coded' | 'byoai' | 'public';

// RoomOwner —— the two names the welcome says: the full name in headings, the first name in sentences.
export type RoomOwner = { full_name: string; handle: string };

// displayName / firstName —— one naming rule on the visitor side: the full name in headings
// ("Nora Newcomer"), the first name in sentences and buttons ("Nora"). The handle is for addresses.
function displayName(owner: RoomOwner): string {
  return owner.full_name || owner.handle;
}

export function firstName(owner: RoomOwner): string {
  return ownerFirstName(owner.full_name, owner.handle);
}

// An empty session doesn't draw the rule below the welcome copy. With a
// transcript it's a "welcome copy ends here" divider; without one, it would
// pair with the rule at the top of the input area to frame the space in
// between as a **bordered empty box** — which reads not as "no content
// here yet" but as "something failed to load" (UX-72).
export function RoomWelcome({ owner, mode, visitor, code, provider, hasDialogs, showTry }: {
  owner: RoomOwner; mode: RoomMode; visitor: string | null; code: string; provider: string;
  hasDialogs: boolean; showTry: boolean;
}) {
  const t = useTranslations('visitor.chatRoom');
  const handle = firstName(owner);
  // One welcome per mode. The code sentence renders only in coded mode, where a code exists.
  const welcomes: Record<RoomMode, React.ReactNode> = {
    coded: <CodedWelcome handle={handle} visitor={visitor} code={code} showTry={showTry} />,
    byoai: <ByoaiWelcome handle={handle} provider={presetLabel(provider)} />,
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
        {welcomes[mode]}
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

// ── starters ───────────────────────────────────────────────
// The input itself is the SDK's one Composer (every chat surface renders it); the room supplies
// only its cold-start starters.

type StarterKey =
  | 'starterCoded1' | 'starterCoded2' | 'starterCoded3' | 'starterByoai1' | 'starterByoai2'
  | 'starterPublic1' | 'starterPublic2';

const STARTERS: Record<RoomMode, readonly StarterKey[]> = {
  coded: ['starterCoded1', 'starterCoded2', 'starterCoded3'],
  byoai: ['starterByoai1', 'starterByoai2'],
  public: ['starterPublic1', 'starterPublic2'],
};

// useStarters —— the cold-start questions in the page's language (visitor.chatRoom.starter*).
export function useStarters(mode: RoomMode): string[] {
  const t = useTranslations('visitor.chatRoom');
  return STARTERS[mode].map((k) => t(k));
}
