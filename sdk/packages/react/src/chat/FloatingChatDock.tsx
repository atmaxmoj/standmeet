// FloatingChatDock —— lets a visitor chat without leaving the page, from
// any surface (blog/wiki/output, a microsite on a phone). collapsed = the pill
// button in the bottom-right corner; expanded = the floating panel (transcript +
// the one Composer).
//
// Multi-conversation model: the dock passes docContext, and useChat uses it to
// lazily resolve **this member's own** conversation on this doc (POST
// /conversations, independent of the main chat) — transcripts don't
// cross-contaminate. The member (name) and the turn quota are shared;
// "cross-awareness" comes from the backend injecting all of that member's
// conversations into the instruction, so this thread can answer using things
// discussed elsewhere.
//
// SSR-safe: every zustand / fetch / WebStorage call runs only after mount.
// **The pill doesn't render in public mode**: nobody is paying for inference.
// It shows only in byoai / code mode.

'use client';

import { useId, useRef } from 'react';
import type { DocContext } from '@standmeet/agent-core';

import { useChatT } from '../i18n.js';
import { usePopoverOpen } from '../LangSwitch.js';
import type { SessionMode } from './use-chat.js';
import { ChatTranscript, ChatProgress } from './ChatTranscript.js';
import { Composer } from './Composer.js';
import { useChatController } from './chat-controller.js';
import { usePinToBottom } from './pin-to-bottom.js';
import { useVisitorSessionStore, useVisitorChatAvailable } from './session-store.js';

type Controller = ReturnType<typeof useChatController>;

// docContext —— the doc the visitor is currently on, so the AI can resolve
// "this/this article/this project" (#36). Whether the pill renders reads the
// same criterion as the reader's about-card (`useVisitorChatAvailable`, UX-86).
export function FloatingChatDock({ docContext }: { docContext?: DocContext }) {
  const canAsk = useVisitorChatAvailable();
  const mode = useModeFromVisitorStore();
  return canAsk ? <OwnDock mode={mode} docContext={docContext} /> : null;
}

function OwnDock({ mode, docContext }: { mode: SessionMode; docContext?: DocContext }) {
  const ci = useChatController(mode, docContext);
  return <DockPanel ci={ci} handle="" starters={[]} />;
}

// DockPanel —— the pill + panel around a conversation someone else holds: the app's reader pages
// (above) and a microsite agent on a narrow screen (Agent) both render this one.
export function DockPanel({ ci, handle, starters, placeholder, head, corner }: {
  ci: Controller; handle: string; starters: readonly string[]; placeholder?: string;
  head?: React.ReactNode; corner?: React.ReactNode;
}) {
  // open follows the popover's own toggle event (a native listener: React 18 has no popover
  // onToggle), so aria-expanded is always what the browser shows.
  const panelRef = useRef<HTMLDialogElement | null>(null);
  const open = usePopoverOpen(panelRef);
  const panelId = useId();
  const titleId = `${panelId}-title`;
  // MWG dialog rule 2: the page stays usable while the panel is open, so a non-modal
  // <dialog popover="manual"> — top layer, named by its visible title, and closed by its ✕, the pill or Esc
  // (a manual popover gets no Esc of its own). No display utility on it: the UA's closed-popover
  // display:none must win.
  return (
    <>
      <ChatTrigger open={open} pending={ci.chat.pending} panelId={panelId} />
      <dialog
        id={panelId} ref={panelRef} popover="manual" aria-labelledby={titleId}
        onKeyDown={(e) => { (e.key === 'Escape') && e.currentTarget.hidePopover(); }}
        className="sm-floating-chat-panel sm-rise" data-testid="floating-chat-panel"
      >
        {open ? <PanelBody ci={ci} handle={handle} starters={starters} placeholder={placeholder} head={head} corner={corner} panelId={panelId} /> : null}
      </dialog>
    </>
  );
}

function PanelBody({ ci, handle, starters, placeholder, head, corner, panelId }: {
  ci: Controller; handle: string; starters: readonly string[]; placeholder?: string;
  head?: React.ReactNode; corner?: React.ReactNode; panelId: string;
}) {
  const scrollRef = usePinToBottom<HTMLDivElement>(ci.chat.dialogs);
  const t = useChatT('dock');
  return (
    <>
      <PanelHead extra={head} titleId={`${panelId}-title`} panelId={panelId} />
      <div ref={scrollRef} className="sm-floating-chat-transcript sm-floating-chat-compact">
        {ci.chat.dialogs.length === 0 && !ci.chat.pending
          ? <EmptyHint />
          : (
            <ChatTranscript
              dialogs={ci.chat.dialogs} onAsk={ci.onAsk}
              conversationID={ci.chat.conversationID} noteEvent={ci.chat.noteEvent}
            />
          )}
        <ChatProgress dialogs={ci.chat.dialogs} />
      </div>
      <div className="sm-floating-chat-form">
        <Composer
          variant="dock" autoFocus labelledBy={`${panelId}-title`}
          dialogs={ci.chat.dialogs} input={ci.input} setInput={ci.setInput} onSubmit={ci.onAsk}
          pending={ci.chat.pending} exhausted={ci.exhausted}
          ghost={ci.ghost} onAcceptGhost={ci.onAcceptGhost}
          handle={handle} placeholder={placeholder ?? t('followUp')}
          showStarters={ci.chat.dialogs.length === 0} starters={starters}
          transcribe={ci.chat.transcribe} corner={corner}
        />
      </div>
    </>
  );
}

// useModeFromVisitorStore —— derives mode from the visitor-session store.
// A fresh visitor with no session → 'public' (pill doesn't render).
function useModeFromVisitorStore(): SessionMode {
  const session = useVisitorSessionStore((s) => s.session);
  return !session ? 'public' : session.byoai ? 'byoai' : 'code';
}

// popoverTarget toggles the panel natively; aria-expanded comes from the panel's toggle event.
// The settled rule for control names (round 15): the visible words never change with state — the
// pill always reads "ask", its name is those words (smc-g-more draws ▸ / ▾ from aria-expanded with
// empty alt text, round 19), and aria-expanded carries open/closed. A pending turn adds an aria-hidden "···" after the words. The
// panel's own ✕ button closes it.
function ChatTrigger({
  open, pending, panelId,
}: { open: boolean; pending: boolean; panelId: string }) {
  const t = useChatT('dock');
  return (
    <button
      type="button" popoverTarget={panelId}
      data-testid="floating-dock-pill"
      aria-expanded={open}
      className="sm-floating-chat-trigger"
    >
      <span className="sm-floating-chat-pending">
        <span className="smc-g-more">{t('ask')}</span>
        {pending ? <PendingDots /> : null}
      </span>
    </button>
  );
}

function PendingDots() {
  return <span aria-hidden="true"><span className="sm-dot">·</span><span className="sm-dot">·</span><span className="sm-dot">·</span></span>;
}

function PanelHead({ extra, titleId, panelId }: { extra?: React.ReactNode; titleId: string; panelId: string }) {
  const t = useChatT('dock');
  return (
    <header className="sm-floating-chat-head">
      <span id={titleId} className="smc-dock-title">{t('askTheAI')}</span>
      {extra}
      <button
        type="button" popoverTarget={panelId} popoverTargetAction="hide"
        className="smc-dock-close" data-testid="floating-chat-close"
      >
        {t('closeWord')}
      </button>
    </header>
  );
}

function EmptyHint() {
  const t = useChatT('dock');
  return <p className="sm-floating-chat-empty">{t('emptyHint')}</p>;
}
