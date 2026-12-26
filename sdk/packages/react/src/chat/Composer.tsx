// Composer —— the one chat input: the app room, the floating dock, a microsite rail and the embed
// all render this, so what the input does (queue while a turn runs, take the ghost with Tab, fold
// a long paste into an attachment, lock at the quota) is the same everywhere. Moved from the app's
// ChatRoom, where it was written.

'use client';

import { useEffect, useId, useRef, useState, type ReactElement, type ReactNode, type RefObject } from 'react';

import { useChatT } from '../i18n.js';
import { composerPlaceholder, pickGhost, tabAccept } from './ghost-text.js';
import { useBlockStore } from './block-store.js';
import { useDockButtonsStore } from './dock-buttons-store.js';
import { dispatchComposerKey, useAutoGrowTextarea } from './composer-keys.js';
import { composeMessage, useComposerAttachments } from './composer-attachments.js';
import { AttachmentChips, QuoteChip } from './ComposerAttachments.js';
import { CopyChat } from './CopyChat.js';
import type { Dialog } from './dialog-stream.js';
import { GhostAccept, GhostText } from './GhostText.js';
import type { Transcribe } from './session-transcribe.js';
import { appendSpoken, clock, useVoiceInput, type VoiceInput } from './use-voice-input.js';

// ComposerProps —— the input's state lives in the caller (useChatController), so a layout can
// put the progress line, the transcript and this input wherever it wants.
export type ComposerProps = {
  // dialogs —— the conversation this input belongs to, for the copy control under it.
  dialogs: readonly Dialog[];
  input: string; setInput: (v: string) => void; onSubmit: (q: string) => void;
  pending: boolean; exhausted: boolean;
  ghost: string | null; onAcceptGhost: (g: string) => void;
  // handle —— the limit-reached sentence must name the person: the quota was
  // issued by **this person**, and asking for more means going back to them.
  // "contact the owner" is an address-less suggestion to a visitor.
  handle: string;
  // placeholder —— the page's own prompt (a microsite passes its copy); the room's is "ask…".
  placeholder?: string;
  // variant —— room: the chat page's input, sticky at the bottom (default). dock: the floating
  // panel and the rail, smaller type. inline: in a page's flow, where the author put it.
  variant?: 'room' | 'dock' | 'inline';
  // autoFocus —— the room is a chat page, so the caret starts in the input; a reading page's
  // rail must not steal focus from the letter.
  autoFocus?: boolean;
  // labelledBy —— the id of a visible heading that already names this input (the dock panel's and
  // the rail's "ask the AI"). Without one the composer shows its own visible label: the input's name
  // is always words on screen, never an aria-label only (WCAG 2.5.3, round 15 D7).
  labelledBy?: string;
  // transcribe —— the conversation's own (ChatState): the mic's recording → its text.
  transcribe: Transcribe;
  // quote —— words of the page the next question is about ('' = none). It goes with the question.
  quote?: string; setQuote?: (q: string) => void;
  // corner —— one small control at the right end of the status line (the own-key offer).
  corner?: ReactNode;
};

// tryVisible —— don't show TRY while a ghost is present. Both are saying
// "here's what you can ask", but they mean different things: TRY is the
// fixed starters carried by the code (cold-start scaffolding), while ghost
// is generated from **the turn that just happened**. Sitting right next to
// each other in two different visual languages, the visitor just reads
// "there's a pile of suggestions" and can't tell which relates to the last
// turn (UX-35). Once a ghost appears, the scaffolding steps aside.
export function tryVisible(showStarters: boolean, ghost: string | null): boolean {
  return showStarters && (ghost === null || ghost === '');
}

export function Composer({ showStarters, starters, ...rest }: ComposerProps & {
  showStarters: boolean; starters: readonly string[];
}) {
  const showTry = tryVisible(showStarters, rest.ghost) && starters.length > 0;
  return (
    <div className={`smc-composer is-${rest.variant ?? 'room'}`}>
      {/* Starters and dock buttons stay live while a turn answers: a pick is queued like a typed
          question (F-A-42, global rule 10). */}
      <DockButtons onPick={rest.onSubmit} />
      {showTry && <StarterChips starters={starters} onPick={rest.onSubmit} />}
      <ComposerForm {...rest} showStarters={showStarters} starters={starters} />
    </div>
  );
}

function ComposerForm(p: ComposerProps & { showStarters: boolean; starters: readonly string[] }) {
  // blocked only governs the ghost: don't show a hint while a turn is in
  // flight (that hint was generated from the previous turn and is stale by
  // now). **It no longer governs whether the input can be typed into** —
  // see disabled below (F-A-42).
  const blocked = p.pending || p.exhausted;
  const ghost = pickGhost({ value: p.input, blocked, ghost: p.ghost });
  // tabTarget —— what Tab fills: the dynamic ghost if one is shown, else the first visible starter
  // (owner, 2026-10-30). Separate from the visual `ghost` above so a starter fills on Tab without
  // also being drawn as an overlay — it already shows as a TRY chip. Empty / typed / blocked gating
  // lives in tabAccept, so a typed box or a page with no suggestion leaves Tab to its default.
  const tabTarget = tabAccept({
    value: p.input, blocked, ghost: p.ghost, showStarters: p.showStarters, starters: p.starters,
  });
  const t = useChatT('composer');
  // The ghost **never goes into placeholder** (F-A-25): placeholder doesn't
  // wrap, so a longer hint gets clipped mid-sentence and the visitor can't
  // read it far enough to know what they're being steered toward. It's
  // rendered instead by GhostText as a wrapping overlay layer, and
  // composerPlaceholder blanks the placeholder whenever a ghost is present —
  // rendering both layers would overlap text.
  const placeholder = composerPlaceholder({
    locked: p.exhausted, lockedText: t('sessionFull'), ghost, fallback: p.placeholder ?? t('placeholder'),
  });
  const att = useComposerAttachments();
  const taRef = useRef<HTMLTextAreaElement>(null);
  useAutoGrowTextarea(taRef, p.input);
  const { quote = '', setQuote = noQuote } = p;
  const compose = (text: string): string => composeMessage(text, att.attachments, quote);
  // sendComposed —— send it off + clear attachments (clearing the input
  // happens inside onAsk).
  const sendComposed = (msg: string): void => {
    p.onSubmit(msg);
    att.clear();
    setQuote('');
  };
  // voice —— a spoken question is sent the moment it is transcribed (owner 2026-10-02: "自动识别
  // 断句自行发送"), joined to anything already typed. A locked session keeps it in the box.
  const voice = useVoiceInput(p.transcribe, (spoken) => {
    const text = appendSpoken(p.input, spoken);
    return isComposerReady(text, p.exhausted)
      ? sendComposed(compose(text))
      : p.setInput(text);
  });
  // submit —— assemble the final message from the input text + any attached
  // raw text, then send it. Enter and clicking the button go through the
  // same path; the ready guard uses && rather than if (presentation code
  // bans if).
  // An ASK on an empty box is not silent: focus returns to the field and one line says why.
  const empty = useEmptyAsk(taRef, p.input);
  // Out of questions, a press does nothing: the limit line already says why and holds focus.
  const sendOrNudge = (msg: string): void => (msg.trim() === '' ? empty.nudge() : sendComposed(msg));
  const submit = (): void => (p.exhausted ? undefined : sendOrNudge(compose(p.input)));
  const fieldId = useId();
  const voiceText = useVoiceText(voice);
  const status = useStatusLine(empty, voiceText);
  return (
    // data-exhausted —— out of questions, the dead box goes (chat.css): the way forward is all that is left.
    <form onSubmit={(e) => { e.preventDefault(); submit(); }} data-testid="chat-input" data-exhausted={p.exhausted}>
      {p.labelledBy === undefined ? <label htmlFor={fieldId} className="smc-composer-label">{t('label')}</label> : null}
      <QuoteChip quote={quote} onRemove={() => { setQuote(''); }} />
      <AttachmentChips attachments={att.attachments} onRemove={att.remove} />
      {/* Each end stays in its own place (UX-85): `›` marks "writing starts
          here" and belongs to the **first line**; `ASK` means "press this
          when done" and belongs to the **last line**. So the row box aligns
          to the top (pinning the caret), while ASK sinks to the bottom on
          its own via `self-end`. */}
      <div className="smc-composer-row">
        <span className="smc-composer-prompt" aria-hidden="true" />
        {/* While a ghost is present, GhostText sets this cell's height (it
            wraps), with the textarea floating on top of it; the moment the
            visitor types, pickGhost returns null and the textarea returns to
            normal flow, with useAutoGrowTextarea managing its height.
            **readOnly only checks exhausted**: "the previous turn is still
            answering" is not terminal — the product accepts the question
            and queues it (global rule 10; F-A-42). readOnly, not disabled:
            a disabled field drops focus to <body> before the limit line can
            take it. aria-invalid follows the empty-ASK reason below. */}
        <div className="smc-composer-cell">
          <textarea
            ref={taRef} id={fieldId} rows={1} value={p.input}
            onChange={(e) => p.setInput(e.target.value)}
            onPaste={(e) => { att.onPaste(e); }}
            onKeyDown={(e) => dispatchComposerKey(e, {
              ghost: tabTarget, onSubmit: submit, onAccept: p.onAcceptGhost,
            })}
            placeholder={placeholder}
            aria-labelledby={p.labelledBy}
            aria-describedby={status === 'empty' ? EMPTY_HINT_ID : undefined}
            aria-invalid={empty.show}
            readOnly={p.exhausted}
            className={ghost === null ? 'smc-composer-input' : 'smc-composer-input is-over-ghost'}
            autoComplete="off" spellCheck={false} enterKeyHint="send" autoFocus={p.autoFocus === true}
            data-testid="chat-input-field"
            data-ghost={ghost ?? ''}
          />
          <GhostText text={ghost} id={`${fieldId}-ghost`} />
        </div>
        <MicButton voice={voice} />
        <ComposerAction exhausted={p.exhausted} />
      </div>
      <GhostAccept text={ghost} onAccept={acceptAndFocus(p.onAcceptGhost, taRef)} ghostId={`${fieldId}-ghost`} />
      {/* One status slot under the row for the empty-ASK reason and the mic's line. It stays mounted.
          The mic's line moves no focus, so it sits in the live part. The empty-ASK reason moves focus
          into the field, which reads it through aria-describedby, so it sits in the plain part (the
          live part only when the press came from the field itself). Each is read once. Its line is
          always reserved (chat.css), so ASK and SPEAK do not move when a message appears (round 16
          F1). It holds one line at a time: the newer of the two replaces the older (round 17 H2). */}
      <div className="smc-composer-foot">
        <p className="smc-composer-status">
          <StatusParts
            node={STATUS_VIEW[status]({ emptyAsk: t('emptyAsk'), voice: voiceText })}
            live={status === 'voice' || empty.echo}
          />
        </p>
        <CopyChat dialogs={p.dialogs} />
        {p.corner}
      </div>
      <LimitLine exhausted={p.exhausted} handle={p.handle} />
    </form>
  );
}

// noQuote —— a composer whose page offers nothing to quote.
function noQuote(): void { /* nothing to clear */ }

// acceptAndFocus —— take the ghost, then put the caret in the field: the pressed button unmounts
// once the field holds text, and focus must not drop to <body>.
function acceptAndFocus(accept: (g: string) => void, field: RefObject<HTMLTextAreaElement | null>) {
  return (g: string): void => {
    accept(g);
    field.current?.focus();
  };
}

// ponytail: one fixed id; two composers on one page would share it (the hint text is identical).
const EMPTY_HINT_ID = 'smc-empty-hint';

// useEmptyAsk —— an ASK with nothing typed bumps a counter; an effect then moves focus into the
// field, after the hint is rendered and named by aria-describedby, so a screen reader reads it on
// focus (MWG accessible-error-announcement). Typing hides the hint. echo —— the press came from the
// field itself (Enter in it): focus does not move, so the hint goes to the live part instead. Either
// way it is read once.
function useEmptyAsk(field: RefObject<HTMLTextAreaElement | null>, input: string) {
  const [tried, setTried] = useState(0);
  const [echoAt, setEchoAt] = useState(0);
  useEffect(() => {
    const el = field.current;
    const had = el !== null && (el.getRootNode() as Document | ShadowRoot).activeElement === el;
    (tried > 0) && el?.focus();
    setEchoAt(had ? tried : 0);
  }, [tried, field]);
  // Typing settles it: the box emptying on send is not a new empty ASK.
  useEffect(() => { (input.trim() !== '') && setTried(0); }, [input]);
  return {
    tried, show: tried > 0 && input.trim() === '', echo: tried > 0 && echoAt === tried,
    nudge: () => setTried((n) => n + 1),
  };
}

// StatusKind —— which one line the status slot shows. The empty-ASK reason and the mic's line never
// show together: when both apply, the one that appeared last wins (round 17 H2).
type StatusKind = 'empty' | 'voice' | 'none';

// Both present → undefined here, and the latest one decides.
const STATUS_ALONE: Record<string, StatusKind | undefined> = {
  'false|false': 'none', 'true|false': 'empty', 'false|true': 'voice',
};

function useStatusLine(empty: { tried: number; show: boolean }, voiceText: string): StatusKind {
  const [latest, setLatest] = useState<StatusKind>('none');
  useEffect(() => { (empty.tried > 0) && setLatest('empty'); }, [empty.tried]);
  useEffect(() => { (voiceText !== '') && setLatest('voice'); }, [voiceText]);
  return STATUS_ALONE[`${empty.show}|${voiceText !== ''}`] ?? latest;
}

const STATUS_VIEW: Record<StatusKind, (s: { emptyAsk: string; voice: string }) => ReactNode> = {
  empty: (s) => <span id={EMPTY_HINT_ID} data-testid="chat-empty-hint">{s.emptyAsk}</span>,
  voice: (s) => <span data-testid="chat-voice-line">{s.voice}</span>,
  none: () => null,
};

// StatusParts —— the slot's line in its live part (a line that moves no focus) or its plain part (a
// reason that focus moving into the field reads).
function StatusParts({ node, live }: { node: ReactNode; live: boolean }): ReactElement {
  const [inLive, inPlain] = live ? [node, null] : [null, node];
  return <><span role="status">{inLive}</span>{inPlain}</>;
}

// LimitLine —— when a limit is hit, **say clearly which limit it is, and
// who to talk to next**. The `session full` tag on the box can say "stopped"
// but not "why" or "what to do about it"; the full sentence goes below.
// The input row hides at the limit (chat.css), so focus that was in the input moves to the sentence
// instead of <body>, and focus reads it. A reader elsewhere on the page keeps their place: then the
// sentence moves into the always-mounted live region and is read from there. Read once either way.
function LimitLine({ exhausted, handle }: { exhausted: boolean; handle: string }) {
  const t = useChatT('composer');
  const ref = useRef<HTMLParagraphElement>(null);
  const [live, setLive] = useState(false);
  useEffect(() => { exhausted && setLive(!takeFocusFromForm(ref.current)); }, [exhausted]);
  const line = exhausted ? (
    <p ref={ref} tabIndex={-1} className="smc-limit" data-testid="limit-reached">
      {t('limitReached', { reason: 'turn', handle })}{' '}
      {/* The one way forward, next to the sentence that says what stopped. */}
      <a href="/gate#request" className="smc-limit-ask smc-g-next" data-testid="limit-ask">{t('askMore')}</a>
    </p>
  ) : null;
  return (
    <div>
      <div role="status">{live ? line : null}</div>
      {live ? null : line}
    </div>
  );
}

// takeFocusFromForm —— focus moves to the limit sentence only when it was in this composer (the
// input that just hid) or already lost to <body>; a reader elsewhere on the page keeps their place.
// True when it moved focus.
function takeFocusFromForm(line: HTMLElement | null): boolean {
  const active = document.activeElement;
  const lost = active === null || active === document.body || line?.closest('form')?.contains(active) === true;
  lost && line?.focus();
  return lost;
}

// MicButton —— offered only when the instance has a speech service and the browser can record.
// While the recording is turned into text the button stays focusable (never disabled): aria-busy
// says it waits and a press is ignored. `.smc-mic.is-transcribing` draws it quieter.
function micPress(voice: VoiceInput): { onClick?: () => void; 'aria-busy'?: true } {
  const busy = voice.state === 'transcribing';
  return { onClick: busy ? undefined : voice.toggle, 'aria-busy': busy || undefined };
}

// Press to record, press again to stop; while the recording is turned into text it waits.
// The settled rule for control names: the visible word ("speak") is the name and never changes;
// aria-pressed says it is recording; the running clock is an aria-hidden decoration after the word.
function MicButton({ voice }: { voice: VoiceInput }) {
  const t = useChatT('voice');
  const recording = voice.state === 'recording';
  return voice.available ? (
    <button
      type="button" {...micPress(voice)}
      className={`smc-mic is-${voice.state}`} data-testid="chat-mic" data-state={voice.state}
      aria-pressed={recording}
    >
      <svg className="smc-mic-icon" viewBox="0 0 24 24" aria-hidden="true">
        {recording ? <StopGlyph /> : <MicGlyph />}
      </svg>
      <span className="smc-mic-label">{t('label')}</span>
      {recording
        ? <span className="smc-mic-timer" aria-hidden="true" data-testid="chat-mic-timer">{clock(voice.seconds)}</span>
        : null}
    </button>
  ) : null;
}

// The icon says what a press does: a microphone starts, a square stops.
function MicGlyph() {
  return <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>;
}

function StopGlyph() {
  return <rect className="smc-mic-stop" data-testid="chat-mic-stop" x="5" y="5" width="14" height="14" rx="2" />;
}

// useVoiceText —— what the mic is doing, or the one sentence on why it didn't work ('' = nothing).
// It renders inside the composer's one status slot, so a problem that appears is read.
function useVoiceText(voice: VoiceInput): string {
  const t = useChatT('voice');
  return voice.state === 'transcribing' ? t('transcribing') : voice.problem === '' ? '' : t(voice.problem);
}

// is-over-ghost —— while a ghost is present, the textarea is absolutely positioned over GhostText
// (which determines the height); otherwise it returns to normal flow and grows its own height.
// Both share one typography rule in chat.css, or text jumps at the instant a ghost is accepted.

// isComposerReady —— whether it can be sent. **pending is not in the
// criteria** (F-A-42): a question sent while the previous turn is in flight
// is queued by `useChat` and lands in the transcript right away, no longer
// silently dropped. `exhausted` still blocks, because that's terminal.
function isComposerReady(msg: string, exhausted: boolean): boolean {
  return msg.trim() !== '' && !exhausted;
}

function ComposerAction({ exhausted }: { exhausted: boolean }) {
  const t = useChatT('composer');
  return exhausted ? (
    <span className="smc-composer-full">{t('sessionFull')}</span>
  ) : (
    // **Not grayed out** while the previous turn is in flight: pressing it
    // queues the question and it lands in the transcript right away, so it
    // stays "Ask" (F-A-42).
    <button type="submit" className="smc-composer-send">
      <span className="smc-g-enter">{t('ask')}</span>
    </button>
  );
}

function StarterChips({ starters, onPick }: {
  starters: readonly string[]; onPick: (q: string) => void;
}) {
  const t = useChatT('composer');
  return (
    <div className="smc-starters" data-testid="starter-chips">
      <span className="smc-starters-label">{t('try')}</span>
      {starters.map((q, i) => (
        <StarterChip key={q} q={q} last={i === starters.length - 1} onPick={onPick} />
      ))}
    </div>
  );
}

function StarterChip({ q, last, onPick }: { q: string; last: boolean; onPick: (q: string) => void }) {
  return (
    <span>
      {/* The chips leave once the question is sent: the caret goes to the field first, never <body>. */}
      <button type="button" onClick={(e) => { focusComposerField(e.currentTarget); onPick(q); }} className="smc-starter">
        &ldquo;{q}&rdquo;
      </button>
      {!last && <span className="smc-starter-sep">/</span>}
    </span>
  );
}

function focusComposerField(from: HTMLElement): void {
  from.closest('.smc-composer')?.querySelector<HTMLElement>('.smc-composer-input')?.focus();
}

// ── dock buttons (#109/#110) ─────────────────────────────────
// ≤2 shortcut buttons the owner configures on a role. Clicking = send the
// owner-written "trigger phrase" as a visitor message (the same path as
// typing). ACL disables the block → grayed out.

function DockButtons({ onPick }: { onPick: (q: string) => void }) {
  const buttons = useDockButtonsStore((s) => s.buttons);
  const states = useBlockStore((s) => s.states);
  return buttons.length === 0 ? null : (
    <div className="smc-dock-buttons" data-testid="dock-buttons">
      {buttons.map((b) => (
        <DockButton
          key={b.block_id}
          blockId={b.block_id}
          title={b.title}
          trigger={b.trigger}
          state={blockState(states, b.block_id)}
          onPick={onPick}
        />
      ))}
    </div>
  );
}

type DockBlockState = { enabled: boolean; reason: string };

function DockButton({
  blockId, title, trigger, state, onPick,
}: {
  blockId: string;
  title: string;
  trigger: string;
  state: DockBlockState;
  onPick: (q: string) => void;
}) {
  // A greyed button says why in visible text beside it (a `title` shows only on mouse hover, never
  // on touch or to most screen readers); the button points at that text.
  const reasonId = `dock-button-reason-${blockId}`;
  return (
    <span className="smc-dock-button-wrap">
      <button
        type="button"
        disabled={!state.enabled}
        onClick={() => onPick(trigger)}
        data-testid={`dock-button-${blockId}`}
        aria-describedby={state.enabled ? undefined : reasonId}
        className="smc-dock-button"
      >
        {title}
      </button>
      {state.enabled ? null : <DockReason id={reasonId} reason={state.reason} />}
    </span>
  );
}

// DockReason —— the block's own policy line, or "unavailable right now" in the page's language.
function DockReason({ id, reason }: { id: string; reason: string }) {
  const t = useChatT('dock');
  return <span id={id} className="smc-dock-button-reason">{reason === '' ? t('unavailable') : reason}</span>;
}

// blockState —— read a block's enabled/disabled reason from the
// block store. Not found (this session lacks the block) → disabled.
function blockState(
  states: readonly { id: string; enabled: boolean; policy_summary?: string }[],
  id: string,
): DockBlockState {
  const c = states.find((x) => x.id === id);
  return c
    ? { enabled: c.enabled, reason: c.policy_summary ?? '' }
    : { enabled: false, reason: '' };
}
