// useChatWidth —— the reader chat's right rail, resized from its left edge by pointer or keyboard.
//
// The width lives in one CSS variable on <html>. ReaderShell.module.css clamps it (a chat that can
// hold a sentence, an article that can still be read), so whatever is dragged or stored stays
// usable on any window, and nothing here repeats those limits. The choice is this browser's
// (localStorage), and app/layout.tsx puts it back before first paint, so the rail does not jump.

import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';

const CHAT_WIDTH_VAR = '--sm-chat-w';
const CHAT_WIDTH_KEY = 'standmeet-chat-w'; // read by app/layout.tsx's boot script
const STEP = 24;
const WIDEST = 100_000; // the CSS clamp brings it down to what the window allows

function show(px: number): void {
  document.documentElement.style.setProperty(CHAT_WIDTH_VAR, `${Math.round(px)}px`);
}

function store(px: number | null): void {
  try {
    if (px === null) localStorage.removeItem(CHAT_WIDTH_KEY);
    else localStorage.setItem(CHAT_WIDTH_KEY, String(Math.round(px)));
  } catch { /* storage blocked: the width holds for this page */ }
}

const KEY_TARGET: Record<string, (width: number) => number> = {
  ArrowLeft: (w) => w + STEP,
  ArrowRight: (w) => Math.max(w - STEP, 0),
  Home: () => 0,
  End: () => WIDEST,
};

const railOf = (handle: Element): HTMLElement => handle.parentElement ?? document.body;

export function useChatWidth() {
  const handle = useRef<HTMLDivElement>(null);
  const grab = useRef(0); // where on the handle the pointer took hold
  const moved = useRef(false);
  // The rail's share of the window, in percent: what the separator reports to a screen reader.
  const [share, setShare] = useState(0);

  const report = useCallback((): void => {
    if (handle.current === null) return;
    setShare(Math.round((railOf(handle.current).offsetWidth / window.innerWidth) * 100));
  }, []);
  useEffect(report, [report]);

  // keep —— the width as the CSS allowed it becomes the choice.
  const keep = useCallback((rail: HTMLElement): void => {
    show(rail.offsetWidth);
    store(rail.offsetWidth);
    report();
  }, [report]);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0) return;
    moved.current = false;
    grab.current = e.clientX - railOf(e.currentTarget).getBoundingClientRect().left;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>): void => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    moved.current = true;
    show(railOf(e.currentTarget).getBoundingClientRect().right - e.clientX + grab.current);
  };
  const onLostPointerCapture = (e: PointerEvent<HTMLDivElement>): void => {
    if (moved.current) keep(railOf(e.currentTarget));
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    const target = KEY_TARGET[e.key];
    if (target === undefined) return;
    e.preventDefault();
    const rail = railOf(e.currentTarget);
    show(target(rail.offsetWidth));
    keep(rail);
  };
  // onDoubleClick —— the way without a drag: widest, and back to the usual width.
  const onDoubleClick = (): void => {
    const root = document.documentElement.style;
    if (handle.current === null) return;
    if (root.getPropertyValue(CHAT_WIDTH_VAR) === '') {
      show(WIDEST);
      keep(railOf(handle.current));
      return;
    }
    root.removeProperty(CHAT_WIDTH_VAR);
    store(null);
    report();
  };

  return {
    share, handle,
    events: { onPointerDown, onPointerMove, onLostPointerCapture, onKeyDown, onDoubleClick },
  };
}
