// AskSelection —— the button that appears over selected text and puts it in the composer as a quote
// (docs/design/ask-selection.md). It sends nothing.
//
// Where it stands: under the text for a mouse (inline position below), above the ask bar for a finger
// (chat.css, pointer: coarse), because the phone's own copy menu and handles are at the text.

'use client';

import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { createPortal } from 'react-dom';

import { useChatT } from '../i18n.js';
import { selectedPassage, spotFor, type Passage, type Spot } from './passage.js';

interface Shown { passage: Passage; spot: Spot | null }

export function AskSelection({ from, ownerName, chat, onQuote }: {
  // from —— the selector of the text that can be quoted.
  from: string;
  // ownerName —— who is asked: "Ask Nora". Without one, "ask the AI".
  ownerName?: string;
  // chat —— the chat's own box, which may lie over the text.
  chat: RefObject<HTMLElement | null>;
  // onQuote —— runs inside the press, so the caller can move focus (a phone opens its keyboard only then).
  onQuote: (text: string) => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const { shown, hide } = useShownPassage(from, chat, button);
  const label = useAskLabel(ownerName);
  if (shown === null) return null;
  const press = (): void => {
    hide();
    document.getSelection()?.removeAllRanges();
    onQuote(shown.passage.text);
  };
  return createPortal(
    <button
      ref={button} type="button" data-testid="ask-selection"
      className={shown.spot === null ? 'smc-ask-selection is-away' : 'smc-ask-selection'}
      style={{ '--ask-x': `${shown.spot?.x ?? 0}px`, '--ask-y': `${shown.spot?.y ?? 0}px` } as CSSProperties}
      // The press must not drop the selection before the click reads it.
      onMouseDown={(e) => { e.preventDefault(); }}
      onClick={press}
    >
      {label}
    </button>,
    document.body,
  );
}

function useAskLabel(ownerName: string | undefined): string {
  const composer = useChatT('composer');
  const dock = useChatT('dock');
  return ownerName === undefined || ownerName === '' ? dock('askTheAI') : composer('askOwner', { name: ownerName });
}

// useShownPassage —— follows the page's selection: complete (no mouse button held), its text where the
// page shows it now. Esc hides the button and leaves the selection.
function useShownPassage(
  from: string, chat: RefObject<HTMLElement | null>, button: RefObject<HTMLElement | null>,
): { shown: Shown | null; hide: () => void } {
  const [shown, setShown] = useState<Shown | null>(null);
  useEffect(() => {
    let dragging = false;
    // pressing —— a finger is on the button. A phone clears the selection before the click arrives, and
    // a button that left with it would never get the click.
    let pressing = false;
    const read = (): void => {
      if (pressing) return;
      const passage = dragging ? null : selectedPassage(from);
      setShown(passage === null ? null : { passage, spot: spotFor(passage.range, chat.current) });
    };
    const move = (): void => {
      setShown((s) => (s === null ? null : { ...s, spot: spotFor(s.passage.range, chat.current) }));
    };
    const down = (e: PointerEvent): void => {
      pressing = e.target instanceof Node && button.current?.contains(e.target) === true;
      dragging = !pressing && e.pointerType === 'mouse';
      read();
    };
    const up = (): void => { dragging = false; read(); };
    const key = (e: KeyboardEvent): void => { if (e.key === 'Escape') setShown(null); };
    const on = new AbortController();
    const opts = { signal: on.signal };
    document.addEventListener('selectionchange', read, opts);
    document.addEventListener('pointerdown', down, { ...opts, capture: true });
    document.addEventListener('pointerup', up, { ...opts, capture: true });
    document.addEventListener('pointercancel', up, { ...opts, capture: true });
    document.addEventListener('keydown', key, opts);
    document.addEventListener('scroll', move, { ...opts, capture: true, passive: true });
    window.addEventListener('resize', move, opts);
    return () => { on.abort(); };
  }, [from, chat, button]);
  return { shown, hide: () => { setShown(null); } };
}
