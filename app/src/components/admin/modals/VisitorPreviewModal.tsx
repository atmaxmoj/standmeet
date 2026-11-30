// VisitorPreviewModal — lets the owner see what a visitor lands on with this code,
// and try a chat. Clicking "test this code" starts a session as a real visitor
// (visitor_name = "(owner test)"), sends one message, shows the streamed reply.
//
// Previously the owner could only open an incognito window and pretend to be a
// visitor — now they can run through it right from the card.

'use client';

import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { ModalShell } from '@/components/admin/modals/ModalShell';
import { ownerFirstName } from '@/components/visitor/owner-name';
import { useAdminSession, type AdminSessionState } from '@/lib/admin/use-admin-session';
import { useCodeTest, type CodeTestHook } from '@/lib/admin/use-code-test';

import type { CodeView } from '@/lib/admin/use-codes';
import { usePending } from '@/lib/ui/use-pending';

type Props = { code: CodeView; onClose: () => void };

export function VisitorPreviewModal({ code, onClose }: Props) {
  const t = useTranslations('adminShell.visitorPreview');
  return (
    // View-only: the header's close is the one close; it goes through the shell's guarded close, so
    // a typed test message is not dropped by one tap.
    <ModalShell
      onClose={onClose}
      kicker={t('kicker', { code: code.code })}
      title={code.label}
      maxWidth={680}
    >
      <div className="px-6 py-8 space-y-6 max-h-[75vh] overflow-y-auto">
        <Greeting code={code.code} />
        <SuggestedList items={code.ghosts ?? []} />
        <SelfTest code={code} />
      </div>
    </ModalShell>
  );
}

const accentTag = (chunks: ReactNode) => <span className="text-(--color-ink)">{chunks}</span>;

// Greeting — the room's own heading and welcome (visitor.chatRoom, the same keys and naming rule
// ChatRoom uses), so the preview says what a visitor with this code will read. No visitor has
// picked a name yet, so the greeting is the room's plain "Hi".
const NO_OWNER = { full_name: '', handle: '' };

function ownerOf(s: AdminSessionState): { full_name: string; handle: string } {
  return s.kind === 'ready' ? s.session : NO_OWNER;
}

function Greeting({ code }: { code: string }) {
  const t = useTranslations('visitor.chatRoom');
  const owner = ownerOf(useAdminSession());
  const handle = ownerFirstName(owner.full_name, owner.handle);
  return (
    <div>
      <div className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted) mb-3">
        {t('ready', { handle: owner.full_name || owner.handle })}
      </div>
      <p className="font-serif text-(--color-ink) text-body">
        {t.rich('codedWelcome', { greeting: 'Hi', handle, code, codeLabel: code, accent: accentTag })}
      </p>
    </div>
  );
}

function SuggestedList({ items }: { items: readonly string[] }) {
  return items.length === 0
    ? <EmptySuggested />
    : <SuggestedItems items={items} />;
}

function SuggestedItems({ items }: { items: readonly string[] }) {
  const t = useTranslations('adminShell.visitorPreview');
  return (
      <div>
        <div className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted) mb-2">
          {t('suggestedQuestions')}
        </div>
        <ul className="space-y-1 font-serif italic text-(--color-muted) text-body">
          {items.slice(0, 5).map((q, i) => <li key={i}>&ldquo;{q}&rdquo;</li>)}
        </ul>
      </div>
  );
}

function EmptySuggested() {
  const t = useTranslations('adminShell.visitorPreview');
  return (
    <div className="mono text-meta text-(--color-faint) border border-dashed border-(--color-rule) px-4 py-3 rounded-sm">
      {t('noSuggested')}
    </div>
  );
}

function SelfTest({ code }: { code: CodeView }) {
  const t = useTranslations('adminShell.visitorPreview');
  const hook = useCodeTest();
  return (
    <div className="pt-4 border-t border-(--color-rule)/70 space-y-3">
      <div className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted)">
        {t('testThisCode')}
      </div>
      <SelfTestBody code={code.code} hook={hook} />
    </div>
  );
}

function SelfTestBody({
  code, hook,
}: { code: string; hook: CodeTestHook }) {
  return hook.state.phase === 'idle' || hook.state.phase === 'opening'
    ? <StartRow code={code} hook={hook} />
    : <ChatRow hook={hook} />;
}

function StartRow({
  code, hook,
}: { code: string; hook: CodeTestHook }) {
  const t = useTranslations('adminShell.visitorPreview');
  // Pending, not disabled: a repeat press while the session opens is ignored (lib/ui/use-pending).
  // The words stay fixed; aria-busy + sm-pending's trailing "…" say it is opening.
  const pending = usePending(hook.state.phase === 'opening');
  return (
    <button
      type="button"
      {...pending.props(() => hook.start(code))}
      data-testid="code-self-test-start"
      className="sm-hit sm-btn sm-btn-solid sm-pending"
    >
      {t('openSession')}
    </button>
  );
}

function ChatRow({ hook }: { hook: CodeTestHook }) {
  const [text, setText] = useState('');
  return (
    <div className="space-y-3">
      <ChatInputRow text={text} setText={setText} hook={hook} />
      <ReplyArea hook={hook} />
    </div>
  );
}

function ChatInputRow({
  text, setText, hook,
}: { text: string; setText: (v: string) => void; hook: CodeTestHook }) {
  const t = useTranslations('adminShell.visitorPreview');
  const busy = hook.state.phase === 'streaming';
  const id = useId();
  // A form, so Enter in the field presses send (its submit). The send button's own click runs the
  // send and ignores a repeat press while the reply streams; the form only stops the page reload.
  return (
    <form onSubmit={(e) => e.preventDefault()}>
      <label htmlFor={id} className="block mono text-meta tracking-[0.14em] uppercase text-(--color-muted)">{t('questionLabel')}</label>
      <div className="flex items-baseline gap-2 border-b border-(--color-muted)">
        <input
          id={id}
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t('questionPlaceholder')}
          spellCheck={false}
          data-testid="code-self-test-input"
          className="flex-1 min-w-0 bg-transparent py-2 font-serif text-body"
        />
        <SendBtn busy={busy} onClick={() => hook.send(text)} />
      </div>
    </form>
  );
}

function SendBtn({ busy, onClick }: { busy: boolean; onClick: () => unknown }) {
  const t = useTranslations('adminShell.visitorPreview');
  // Pending, not disabled (lib/ui/use-pending). The words stay "send"; aria-busy + sm-pending's
  // trailing "…" say the reply is streaming.
  const pending = usePending(busy);
  return (
    <button
      type="submit"
      {...pending.props(onClick)}
      data-testid="code-self-test-send"
      className="sm-hit inline-flex items-center mono text-meta tracking-[0.16em] uppercase text-(--color-muted) hover:text-(--color-ink) shrink-0 sm-pending"
    >
      {/* sm-g-enter sits on the words: sm-pending already owns the button's ::after. */}
      <span className="sm-g-enter">{t('send')}</span>
    </button>
  );
}

function ReplyArea({ hook }: { hook: CodeTestHook }) {
  // The error line is always mounted (role="status"); only its text changes, so it is announced.
  return (
    <>
      <p role="status" className="mono text-meta text-(--color-accent)">{hook.state.error ?? ''}</p>
      {hook.state.error === null && <ReplyText reply={hook.state.reply} />}
    </>
  );
}

function ReplyText({ reply }: { reply: string }) {
  return reply === '' ? null : (
    <div
      data-testid="code-self-test-reply"
      className="font-serif text-(--color-ink) text-body whitespace-pre-wrap border-l border-(--color-rule) pl-3 py-1"
    >
      {reply}
    </div>
  );
}

