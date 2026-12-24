// reader-scroll —— a reload keeps the reader where they were.
//
// The reader shell is a fixed frame and the article scrolls inside one element, so the browser's
// own scroll restoration, which is for the window, has nothing to restore: a reload sent the
// reader back to the top of a long essay (owner, 2026-12-24).
//
// This does for that one element what the browser does for the window:
//   - while the reader scrolls, it records the position for the current address (sessionStorage:
//     this tab only, gone when the tab closes);
//   - when the document was loaded by a reload or by back / forward, it puts the position back.
// A fresh visit and a click to another article are not restored: both open at the top, as a
// window does.

const KEY = 'reader-scroll-at:';
const RETRY_MS = 100;
// ponytail: late content (a diagram, an image) grows the page after load, so the position is put
// back again until it holds, for 4 seconds at most. A page that is still growing after that stays
// short of the place; observe the content's size instead if that ever shows.
const RETRIES = 40;
const CLOSE_ENOUGH = 2;
const TAKEOVER = ['wheel', 'touchstart', 'keydown'] as const;

const here = (): string => KEY + window.location.pathname + window.location.search;

// loadedByReturn —— whether this document came from a reload or from back / forward.
function loadedByReturn(): boolean {
  const [nav] = performance.getEntriesByType('navigation');
  const how = nav instanceof PerformanceNavigationTiming ? nav.type : 'navigate';
  return how === 'reload' || how === 'back_forward';
}

// putBack —— set the position, and again while the page is still too short to reach it. It stops
// when the reader takes over (a wheel, a touch, a key). Returns the stop.
function putBack(el: HTMLElement, top: number): () => void {
  let left = RETRIES;
  let timer = 0;
  const stop = (): void => { left = 0; window.clearTimeout(timer); };
  const tick = (): void => {
    el.scrollTop = top;
    const settled = Math.abs(el.scrollTop - top) <= CLOSE_ENOUGH;
    left -= 1;
    timer = settled || left <= 0 ? 0 : window.setTimeout(tick, RETRY_MS);
  };
  TAKEOVER.forEach((input) => window.addEventListener(input, stop, { once: true, passive: true }));
  tick();
  return stop;
}

// restored —— one document load is restored once; a later client-side move to another article is
// a fresh visit.
let restored = false;

// restoreOnce —— put the saved position back when this load is a return. Returns its stop.
function restoreOnce(el: HTMLElement): () => void {
  const saved = Number(window.sessionStorage.getItem(here()));
  const due = !restored && loadedByReturn() && saved > 0;
  restored = true;
  return due ? putBack(el, saved) : () => undefined;
}

// keepReaderScroll —— restore the position of the reader's scroll element after a return, and
// record it while the reader scrolls. Returns the cleanup; an id with no element does nothing.
export function keepReaderScroll(scrollerId: string): () => void {
  const el = document.getElementById(scrollerId);
  if (!el) return () => undefined;
  const stop = restoreOnce(el);
  const record = (): void => { window.sessionStorage.setItem(here(), String(el.scrollTop)); };
  el.addEventListener('scroll', record, { passive: true });
  return () => { stop(); el.removeEventListener('scroll', record); };
}
