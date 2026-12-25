'use client';

import { useEffect, useRef, type RefObject } from 'react';

import type { Dialog } from './dialog-stream.js';

// Following a conversation: the newest question and answer stay on screen as turns arrive (dialogs is
// a fresh array each tick). A reader who scrolls up is left where they are; asking again, or
// scrolling back to the end, picks the conversation up again.

// Scroller —— what moves, how far down it is, and how much of the conversation lies below its edge.
interface Scroller {
  by: HTMLElement | Window;
  top: () => number;
  below: () => number;
}
type ScrollerOf = (el: HTMLElement) => Scroller;

const ownBox: ScrollerOf = (el) => ({
  by: el, top: () => el.scrollTop, below: () => el.scrollHeight - el.clientHeight - el.scrollTop,
});

const wholePage: ScrollerOf = (el) => ({
  by: window, top: () => window.scrollY, below: () => el.getBoundingClientRect().bottom - window.innerHeight,
});

// AT_THE_END —— within this many px of the end counts as being there.
const AT_THE_END = 40;

function useFollow(
  ref: RefObject<HTMLElement | null>, scrollerOf: ScrollerOf, dialogs: readonly Dialog[], fromTheStart: boolean,
): void {
  const following = useRef(fromTheStart);
  const askedTurn = dialogs.at(-1)?.pending === true ? dialogs.length : 0;
  useEffect(() => {
    if (askedTurn > 0) following.current = true;
  }, [askedTurn]);
  useEffect(() => {
    const el = ref.current;
    if (el === null) return undefined;
    const s = scrollerOf(el);
    let last = s.top();
    const onScroll = (): void => {
      const top = s.top();
      // Only a move up stops it: the box growing under a scroll of our own is not the reader leaving.
      following.current = s.below() <= AT_THE_END || (following.current && top >= last);
      last = top;
    };
    s.by.addEventListener('scroll', onScroll, { passive: true });
    return () => { s.by.removeEventListener('scroll', onScroll); };
  }, [ref, scrollerOf]);
  useEffect(() => {
    const el = ref.current;
    if (el === null || !following.current) return;
    const s = scrollerOf(el);
    const below = s.below();
    if (below > 0) s.by.scrollBy({ top: below, behavior: 'instant' });
  }, [dialogs, ref, scrollerOf]);
}

// usePinToBottom —— for a chat with its own scroll box: the app room, the rail, the dock panel, and
// the reader's chat. It opens at the end of the conversation.
export function usePinToBottom<T extends HTMLElement>(dialogs: readonly Dialog[]) {
  const ref = useRef<T>(null);
  useFollow(ref, ownBox, dialogs, true);
  return ref;
}

// useFollowOnPage —— for a chat laid out in the page itself (the home page, a microsite): the page
// scrolls to the end of the chat, composer included. Only once the visitor asks: a restored
// conversation must not pull a page down as it opens.
export function useFollowOnPage<T extends HTMLElement>(dialogs: readonly Dialog[]) {
  const ref = useRef<T>(null);
  useFollow(ref, wholePage, dialogs, false);
  return ref;
}
