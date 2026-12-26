// Agent —— the chat, dropped into any page: a microsite, the embed, the app itself. It is the same
// conversation, transcript and composer the app's own chat renders (useChatController +
// ChatTranscript + Composer); a page only picks where it sits (docs/design/sdk-chat-inheritance.md):
//   · inline —— in the page flow, where the author put it;
//   · rail   —— a column beside the page on a wide screen, the floating dock on a narrow one;
//   · dock   —— the floating pill that opens a panel.
//
// Who is asking decides what it can do, read after mount (the page is prerendered without browser
// storage, and a first render that read it would break hydration):
//   · a code's session in this browser → the code's agent: its persona, corpus, quota, dock buttons;
//   · no code, the owner's public tier usable → answers on the owner's tier;
//   · no code, the tier spent or the page offers it → the visitor brings their own key;
//   · none of these → the ask box hands the question to /gate.
// A coded visitor is never offered their own key: the code's owner pays for their turns.

'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  byoaiOffered, forgetBYOAI, keyStorageAvailable, pageAllowsBYOAI, pageDocContext,
  publicChatEnabled, publicChatSpent, readBYOAIVaultMeta, storeBYOAI, type BYOAICredFull,
} from '@standmeet/sdk-core';
import type { DocContext } from '@standmeet/agent-core';

import { useChatT, useT, WidgetLang } from '../i18n.js';
import { gateHref } from '../widgets/client.js';
import { ByokPanel } from '../widgets/ByokPanel.js';
import { AskSelection } from './AskSelection.js';
import { ChatTranscript, ChatProgress, KEY_LOST_CODES } from './ChatTranscript.js';
import { Composer } from './Composer.js';
import { DockPanel } from './FloatingChatDock.js';
import { useChatController } from './chat-controller.js';
import type { Dialog } from './dialog-stream.js';
import { useDockButtonsStore } from './dock-buttons-store.js';
import { useFollowOnPage, usePinToBottom } from './pin-to-bottom.js';
import { bindVisitorSessionSync, useVisitorSessionStore } from './session-store.js';
import { loadStoredSession } from './stored-session.js';
import type { SessionMode } from './use-chat.js';

export type AgentLayout = 'inline' | 'rail' | 'dock';

export interface AgentProps {
  readonly layout?: AgentLayout;
  // The author's own copy, shown as given in every mode.
  readonly placeholder?: string;
  readonly examples?: readonly string[];
  // The page's language for the chat's own copy. Absent → the language the page declares
  // (<html lang>), else English.
  readonly lang?: string;
  // publicTier —— a codeless visitor answers on the owner's public tier. On the instance's own pages
  // the server says so in the page meta; the embed on another site has no such meta, so its host
  // states it (<standmeet-chat mode="public">).
  readonly publicTier?: boolean;
  // docContext —— the document this agent is about ("can I use IT?" → this page). A microsite reads it
  // from the meta the server injects; a host that has no such meta (the app's reader pages, which are
  // Next SSR, not microsite-served) states it directly so the backend still grounds "this article".
  readonly docContext?: DocContext;
  // compact —— the host pins this inline agent in a small fixed box (the app reader's bottom bar):
  // the own-key panel starts closed there, as in the dock and the rail, so it never covers the page.
  readonly compact?: boolean;
  // quoteFrom —— the selector of the text beside this chat that a reader can select and ask about
  // (docs/design/ask-selection.md). Absent = no such button. The inline layout only.
  readonly quoteFrom?: string;
  // ownerName —— the name on that button ("Ask Nora").
  readonly ownerName?: string;
}

// TIER_SPENT_CODES —— the owner's tier couldn't serve this turn, so offer the visitor their own
// key (the public→BYOAI fallback the owner wanted: "chat on my model until the limit, then the key
// panel"). rate_limited is the provider's own 429; the other three are the instance's public gates
// (gas tank empty / per-IP daily cap / no public provider wired). Any of them → the "use your own
// key" offer, instead of a dead end.
const TIER_SPENT_CODES: ReadonlySet<string> = new Set([
  'rate_limited', 'gas_exhausted', 'public_rate_limited', 'owner_ai_not_configured',
]);

// Who is asking (see the header). 'gate' until resolved after mount. 'gate-insecure' is the gate
// hand-off for a page that offers the visitor's own key, opened where this browser cannot store
// one (plain http from another machine): the ask box says why, instead of only bouncing.
type Asker = 'gate' | 'gate-insecure' | 'coded' | 'coded-byoai' | 'public' | 'key-needed';

function resolveAsker(publicTier: boolean): Asker {
  const stored = loadStoredSession();
  if (stored !== null) return stored.byoai ? 'coded-byoai' : 'coded';
  if (publicTier || publicChatEnabled()) return 'public';
  if (!(publicChatSpent() || pageAllowsBYOAI())) return 'gate';
  return keyStorageAvailable() ? 'key-needed' : 'gate-insecure';
}

// PageThread —— the page this agent sits on: the conversation about it is its own thread (a
// microsite's slug, from the meta the server injects), kept in this browser per page and per code —
// a second code opened on the same page is another visitor, with a thread of its own. A codeless
// visitor keeps one thread per page (bringing their own key does not start a new one).
interface PageThread { asker: Asker; docContext?: DocContext; persistKey: string }

function resolveThread(publicTier: boolean, override?: DocContext): PageThread {
  const docContext = override ?? docContextFromMeta();
  const stored = loadStoredSession();
  const holder = stored === null ? '' : `@${stored.slug !== '' ? stored.slug : stored.conversation_id}`;
  return { asker: resolveAsker(publicTier), docContext, persistKey: `agent:${window.location.pathname}${holder}` };
}

// withAskerNow —— the same conversation, with who is asking read again. A session that ends where only
// the gate is left keeps the open conversation on screen: session-gone.ts moves that visitor on.
function withAskerNow(cur: PageThread | null, publicTier: boolean): PageThread | null {
  const asker = resolveAsker(publicTier);
  return cur === null || cur.asker === asker || GATE_ASKERS.has(asker) ? cur : { ...cur, asker };
}

// docContextFromMeta —— the page's own doc context (og:title + standmeet-microsite slug), used when
// the host didn't pass one in. Only a full triple (path + genre) counts; a title alone is not enough
// to ground "this page" on a specific document.
function docContextFromMeta(): DocContext | undefined {
  const dc = pageDocContext();
  return dc?.path !== undefined && dc.genre !== undefined
    ? { title: dc.title, path: dc.path, genre: dc.genre }
    : undefined;
}

export function Agent(props: AgentProps) {
  // Resolved together after mount, so the conversation starts on its own thread from its first
  // render — never on the main one first.
  const [thread, setThread] = useState<PageThread | null>(null);
  const publicTier = props.publicTier === true;
  // props.docContext must be a STABLE reference (the host memoizes it): a host that swaps it — the
  // app's reader moving between articles without remounting — re-resolves the thread, so a new path
  // gets its own per-article thread; a fresh object every render would re-resolve on every render.
  const docContext = props.docContext;
  useEffect(() => {
    setThread(resolveThread(publicTier, docContext));
    return bindVisitorSessionSync();
  }, [publicTier, docContext]);
  // The stored session can end or begin while the page is open (the mount probe drops a lapsed one):
  // who is asking follows it. Read once at mount, a visitor whose code had lapsed stayed "coded" until
  // a reload, with no session and no own-key offer (sijie.xyz, 2026-12-24).
  useEffect(() => useVisitorSessionStore.subscribe(() => {
    setThread((cur) => withAskerNow(cur, publicTier));
  }), [publicTier]);
  return (
    <WidgetLang.Provider value={props.lang}>
      {thread === null || GATE_ASKERS.has(thread.asker)
        ? <GateHandoff placeholder={props.placeholder} examples={props.examples} insecure={thread?.asker === 'gate-insecure'} />
        : <Conversation thread={thread} {...props} />}
    </WidgetLang.Provider>
  );
}

const GATE_ASKERS: ReadonlySet<Asker> = new Set<Asker>(['gate', 'gate-insecure']);

// GateHandoff —— codeless and no tier to answer on: the ask box carries the question to /gate.
// insecure —— the page offers the visitor's own key, but this browser cannot store one here: the
// reason (byokInsecure) sits right under the box, described by it, so the visitor reads why before
// the hand-off and not only on the gate, below its fold.
function GateHandoff({ placeholder, examples, insecure }: {
  placeholder?: string; examples?: readonly string[]; insecure: boolean;
}) {
  const t = useT();
  const [q, setQ] = useState('');
  const fieldId = useId();
  const noteId = useId();
  const ask = (question: string) => { window.location.href = gateHref(question); };
  return (
    <section data-testid="agent-widget" data-mode="gate" className="smc-agent is-inline">
      {/* The field's name is its visible label (WCAG 2.5.3), not an aria-label only. */}
      <label htmlFor={fieldId} className="smc-composer-label">{t('askLabel')}</label>
      <form className="smc-handoff" onSubmit={(e) => { e.preventDefault(); ask(q); }}>
        <input
          id={fieldId}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={placeholder ?? t('askPlaceholder')}
          aria-describedby={insecure ? noteId : undefined}
          data-testid="agent-widget-input"
          className="smc-handoff-input"
        />
        <button type="submit" data-testid="agent-widget-ask" className="smc-handoff-ask smc-g-enter">{t('ask')}</button>
      </form>
      {insecure && <p id={noteId} className="smc-handoff-insecure" data-testid="agent-widget-insecure">{t('byokInsecure')}</p>}
      <Examples examples={examples} onAsk={ask} />
    </section>
  );
}

function Examples({ examples, onAsk }: { examples?: readonly string[]; onAsk: (q: string) => void }) {
  return examples === undefined || examples.length === 0 ? null : (
    <ul className="smc-examples">
      {examples.map((ex) => (
        <li key={ex}>
          <button type="button" onClick={() => onAsk(ex)} className="smc-starter">&ldquo;{ex}&rdquo;</button>
        </li>
      ))}
    </ul>
  );
}

// Conversation —— everyone who can ask. The tier the turns run on: the code's (coded), or for a
// codeless visitor the owner's public tier until they bring their own key.
function Conversation({ thread, layout = 'inline', placeholder, examples, compact = false, quoteFrom, ownerName }: AgentProps & { thread: PageThread }) {
  const { asker, docContext, persistKey } = thread;
  const coded = asker === 'coded' || asker === 'coded-byoai';
  const [ownKey, setOwnKey] = useState(false);
  useEffect(() => {
    // A key saved in this browser is used up front only when the owner's tier can't serve.
    setOwnKey(!coded && asker === 'key-needed' && readBYOAIVaultMeta() !== null);
  }, [asker, coded]);
  const mode: SessionMode = asker === 'coded' ? 'code' : asker === 'coded-byoai' || ownKey ? 'byoai' : 'public';
  const ci = useChatController(mode, docContext, persistKey);
  const keys = useOwnKeyOffer({ ci, coded, ownKey, setOwnKey, keyNeeded: asker === 'key-needed' });
  const dockCount = useDockButtonsStore((s) => s.buttons.length);
  // The testid is a JSX attribute at each root (not a key here): the release build strips only
  // attributes, and an object key would ship to visitors.
  const surface = {
    'data-mode': keys.waitingForKey ? 'byok' : 'inline',
    'data-dock-count': dockCount,
  };
  // Inline, the host's CSS decides what scrolls: the transcript (the app's reader) or the page. Each
  // hook moves only what overflows, so both run and the other one has nothing to do.
  const transcriptRef = usePinToBottom<HTMLDivElement>(ci.chat.dialogs);
  const inlineRef = useFollowOnPage<HTMLElement>(ci.chat.dialogs);
  // The quote is about the page it was taken from: another page starts without one.
  const [quote, setQuote] = useState('');
  useEffect(() => { setQuote(''); }, [persistKey]);
  const body = (
    <>
      <OwnKeyControls keys={keys} startOpen={layout === 'inline' && !compact} />
      {ci.chat.dialogs.length > 0 && <ClearButton onClear={ci.chat.reset} />}
      <ChatTranscript
        boxRef={transcriptRef}
        dialogs={ci.chat.dialogs} onAsk={ci.onAsk}
        conversationID={ci.chat.conversationID} noteEvent={ci.chat.noteEvent}
      />
      <ChatProgress dialogs={ci.chat.dialogs} />
    </>
  );
  // The rail's head ("ask the AI") names its input; inline has no heading, so the composer shows
  // its own visible label.
  const railHeadId = useId();
  const composer = keys.waitingForKey ? null : (
    <Composer
      labelledBy={layout === 'rail' ? railHeadId : undefined}
      variant={layout === 'inline' ? 'inline' : 'dock'}
      dialogs={ci.chat.dialogs} input={ci.input} setInput={ci.setInput} onSubmit={ci.onAsk}
      pending={ci.chat.pending} exhausted={ci.exhausted}
      ghost={ci.ghost} onAcceptGhost={ci.onAcceptGhost}
      handle="" placeholder={placeholder}
      showStarters={ci.chat.dialogs.length === 0} starters={examples ?? []}
      quote={quote} setQuote={setQuote}
      transcribe={ci.chat.transcribe} corner={<OwnKeyOfferButton keys={keys} />}
    />
  );
  const wide = useWideScreen();
  if (layout === 'dock' || (layout === 'rail' && !wide)) {
    return (
      <section {...surface} data-testid="agent-widget" className="smc-agent is-docked">
        <DockPanel ci={ci} handle="" starters={examples ?? []} placeholder={placeholder}
          head={<OwnKeyControls keys={keys} startOpen={false} />}
          corner={<OwnKeyOfferButton keys={keys} />} />
      </section>
    );
  }
  if (layout === 'rail') return <Rail surface={surface} body={body} composer={composer} dialogs={ci.chat.dialogs} headId={railHeadId} />;
  // Offered only where a question can be sent.
  const askable = quoteFrom !== undefined && composer !== null && !ci.exhausted;
  const takeQuote = (text: string): void => {
    setQuote(text);
    inlineRef.current?.querySelector<HTMLElement>('.smc-composer-input')?.focus({ preventScroll: true });
  };
  return (
    <section ref={inlineRef} {...surface} data-testid="agent-widget" className="smc-agent is-inline">
      {body}{composer}
      {askable && <AskSelection from={quoteFrom} ownerName={ownerName} chat={inlineRef} onQuote={takeQuote} />}
    </section>
  );
}

// Rail —— fixed beside the page. Rendered into <body> so no transformed ancestor of the author's
// page can pin it inside itself; the page's own column makes room (sm-has-agent-rail).
function Rail({ surface, body, composer, dialogs, headId }: {
  surface: Record<string, string | number>; body: React.ReactNode; composer: React.ReactNode;
  dialogs: readonly Dialog[]; headId: string;
}) {
  const scrollRef = usePinToBottom<HTMLDivElement>(dialogs);
  useEffect(() => {
    document.body.classList.add('sm-has-agent-rail');
    return () => { document.body.classList.remove('sm-has-agent-rail'); };
  }, []);
  return createPortal(
    <aside {...surface} data-testid="agent-widget" className="sm-agent-rail">
      <RailHead id={headId} />
      <div ref={scrollRef} className="sm-agent-rail-transcript">{body}</div>
      <div className="sm-agent-rail-composer">{composer}</div>
    </aside>,
    document.body,
  );
}

// RailHead —— says what the column is, the same words the dock's panel uses.
function RailHead({ id }: { id: string }) {
  const t = useChatT('dock');
  return <div className="sm-agent-rail-head"><span id={id} className="smc-dock-title">{t('askTheAI')}</span></div>;
}

// RAIL_MIN_WIDTH —— below this the rail would squeeze the page's column; the dock takes over. The
// same number as chat.css's rail media rule.
const RAIL_MIN_WIDTH = '(min-width: 1024px)';

function useWideScreen(): boolean {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(RAIL_MIN_WIDTH);
    setWide(mq.matches);
    const on = (e: MediaQueryListEvent) => { setWide(e.matches); };
    mq.addEventListener('change', on);
    return () => { mq.removeEventListener('change', on); };
  }, []);
  return wide;
}

type Controller = ReturnType<typeof useChatController>;

interface OwnKeyOffer {
  waitingForKey: boolean;
  showPanel: boolean;
  // spent —— the panel is open because the owner's tier can't serve (no free quota left / rate
  // limited), not because the visitor chose to bring their own key. Drives the panel's intro copy.
  spent: boolean;
  // noPublic —— the owner has no public chat (it is not a spent quota): "only people with a code
  // can ask here", not "the free questions are used up".
  noPublic: boolean;
  showOffer: boolean;
  saved: boolean;
  active: boolean;
  provider: string;
  offer: () => void;
  use: (cred: BYOAICredFull) => Promise<void>;
  forget: () => void;
  // moveTo —— where focus goes once the next render has drawn it (OwnKeyControls moves it).
  moveTo: readonly string[];
  setMoveTo: (selectors: readonly string[]) => void;
}

// useOwnKeyOffer —— the visitor's-own-key path for a codeless visitor: offered when the owner's
// tier can't serve this turn (rate limited) or the page offers it; asked for again when the saved
// key can't be read. Never for a coded visitor.
function useOwnKeyOffer({ ci, coded, ownKey, setOwnKey, keyNeeded }: {
  ci: Controller; coded: boolean; ownKey: boolean; setOwnKey: (b: boolean) => void; keyNeeded: boolean;
}): OwnKeyOffer {
  const [asked, setAsked] = useState(false);
  const [offerable, setOfferable] = useState(false);
  const [saved, setSaved] = useState(false);
  const [moveTo, setMoveTo] = useState<readonly string[]>(NO_MOVE);
  useEffect(() => {
    setOfferable(byoaiOffered());
    setSaved(readBYOAIVaultMeta() !== null);
  }, [ownKey, coded]);
  const lastCode = ci.chat.dialogs.at(-1)?.answer.errorCode ?? '';
  const keyLost = KEY_LOST_CODES.has(lastCode);
  // The saved key is gone (the engine already dropped it): stop saying "on your key" and ask for it
  // again — the next turn must not run on anybody's key until the visitor adds theirs. Once per
  // failed turn: the key the visitor adds next must not be undone by that same old turn.
  const lastID = ci.chat.dialogs.at(-1)?.id ?? '';
  const handled = useRef('');
  useEffect(() => {
    if (keyLost && handled.current !== lastID) {
      handled.current = lastID;
      setOwnKey(false);
    }
  }, [keyLost, lastID, setOwnKey]);
  const available = !coded;
  const showPanel = available && !ownKey && (keyNeeded || asked || keyLost);
  return {
    waitingForKey: available && keyNeeded && !ownKey,
    showPanel,
    // The owner's tier really is out (initial key-needed, or this turn hit a spent code) — as
    // opposed to the visitor opening the panel themselves while the tier still works.
    spent: keyNeeded || TIER_SPENT_CODES.has(lastCode),
    // key-needed without a spent public tier means the page offers a key and there is no public
    // chat; owner_ai_not_configured says the same of this turn.
    noPublic: (keyNeeded && !publicChatSpent()) || lastCode === 'owner_ai_not_configured',
    showOffer: available && !ownKey && !showPanel && (TIER_SPENT_CODES.has(lastCode) || offerable),
    saved,
    active: available && ownKey,
    provider: ownKey ? (readBYOAIVaultMeta()?.provider ?? '') : '',
    moveTo,
    setMoveTo,
    offer: () => {
      if (saved) setOwnKey(true); else setAsked(true);
      setMoveTo(AFTER_OFFER);
    },
    use: async (cred) => {
      await storeBYOAI(cred);
      setAsked(false);
      setOwnKey(true);
      setMoveTo(AFTER_USE);
    },
    forget: () => {
      forgetBYOAI();
      setOwnKey(false);
      setMoveTo(AFTER_FORGET);
    },
  };
}

function OwnKeyControls({ keys, startOpen }: { keys: OwnKeyOffer; startOpen: boolean }) {
  const t = useT();
  // The pressed control unmounts in both cases ("ask with my key" takes the panel away, "forget it"
  // takes the active line away), so focus would drop to <body> (MWG html.md: keep focus when the
  // focused element is removed). It moves, once the next render has drawn the target, to the
  // composer field after a key is added, and to the offer (else the panel, else the field) after
  // it is forgotten.
  const anchor = useRef<HTMLDivElement>(null);
  const { moveTo, setMoveTo } = keys;
  useEffect(() => {
    focusFirstIn(anchor.current, moveTo) && setMoveTo(NO_MOVE);
  }, [moveTo, setMoveTo, keys.active, keys.showOffer, keys.showPanel]);
  return (
    <div ref={anchor} className="smc-key-controls">
      {keys.showPanel && <ByokPanel onUse={keys.use} spent={keys.spent} noPublic={keys.noPublic} startOpen={startOpen} />}
      {keys.active && (
        <p data-testid="agent-widget-byok-active" className="smc-key-active">
          <span>{t('onYourKey', { provider: keys.provider })}</span>
          <button type="button" data-testid="agent-widget-byok-forget" onClick={keys.forget} className="smc-key-forget">
            {t('forgetKey')}
          </button>
        </p>
      )}
    </div>
  );
}

// OwnKeyOfferButton —— the offer, in the composer's corner: small words under the input, so it takes
// no line from the page (owner 2026-12-24).
function OwnKeyOfferButton({ keys }: { keys: OwnKeyOffer }) {
  const t = useT();
  return keys.showOffer ? (
    <button type="button" data-testid="agent-widget-byok-offer" onClick={keys.offer} className="smc-key-offer">
      {t(keys.saved ? 'useSavedKey' : 'useOwnKey')}
    </button>
  ) : null;
}

const NO_MOVE: readonly string[] = [];
const AFTER_USE: readonly string[] = ['.smc-composer-input'];
const AFTER_FORGET: readonly string[] = ['.smc-key-offer', '.smc-byok-summary', '.smc-composer-input'];
// The offer unmounts too: the panel's key field when it opens already, else its one-line summary;
// a saved key goes straight to "on your key", so its "forget it".
const AFTER_OFFER: readonly string[] = ['.smc-byok[open] input[type="password"]', '.smc-byok-summary', '.smc-key-forget'];

// focusFirstIn —— focus the first of `selectors` found inside this agent (its inline section, the
// dock or the rail: the composer sits beside the key controls, not inside them). The release build
// strips testids, so it finds them by class. true once something took focus.
function focusFirstIn(from: HTMLElement | null, selectors: readonly string[]): boolean {
  const root = from?.closest<HTMLElement>('.smc-agent, .sm-agent-rail');
  const el = selectors.map((s) => root?.querySelector<HTMLElement>(s)).find((e) => e !== null && e !== undefined);
  el?.focus();
  return el instanceof HTMLElement;
}

// ClearButton —— a new conversation. A glyph, not a word: the words are its aria-label and title.
function ClearButton({ onClear }: { onClear: () => void }) {
  const t = useT();
  return (
    <div className="smc-clear-row">
      <button
        type="button" data-testid="chat-clear"
        // The button leaves with the transcript: focus goes to the field first, never <body>.
        onClick={(e) => { focusFirstIn(e.currentTarget, AFTER_USE); onClear(); }}
        aria-label={t('newConversation')} title={t('newConversation')} className="smc-clear"
      >
        ↺
      </button>
    </div>
  );
}
