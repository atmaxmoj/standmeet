// focus-clear —— keeps the focused admin control out from under the fixed bottom band: the toasts,
// a form's sticky save line, and the phone's section bar (WCAG 2.4.11 Focus Not Obscured).
//
// scroll-padding (grid-shell.css) covers a focus move the browser scrolls for. It cannot cover two
// cases: a toast that mounts over a control that already has focus (a remove moves focus to the
// next row, then its own toast lands on that row), and a control taller than the space left above
// the band (the note body's textarea), which the browser counts as already in view.

const BAND = '.sm-toaster [data-toast-id], .sm-form-foot, .sm-nav-thumb';

// bandTop —— the top of the highest band piece that overlaps `r`, or Infinity when none does.
// Only pieces that cross the control count: a desktop toast covers the right-hand column only, and
// a save line in its natural place above the control does not cover it.
function bandTop(r: DOMRect): number {
  const tops = Array.from(document.querySelectorAll(BAND), (b) => b.getBoundingClientRect())
    .filter((b) => b.height > 0 && b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top)
    .map((b) => b.top);
  return Math.min(Infinity, ...tops);
}

// revealFocused —— scrolls the focused control in #admin-content clear of the band. First the
// browser's own nearest scroll (it honours scroll-padding); then, for a control taller than the
// visible space, the remaining overlap, but never so far that the control's top leaves the view.
export function revealFocused(): void {
  const scroller = document.getElementById('admin-content');
  const el = document.activeElement;
  if (!scroller || !(el instanceof HTMLElement) || !scroller.contains(el) || el.closest(BAND)) return;
  if (bandTop(el.getBoundingClientRect()) === Infinity) return;
  el.scrollIntoView({ block: 'nearest' });
  const r = el.getBoundingClientRect();
  const over = r.bottom - bandTop(r);
  const room = r.top - scroller.getBoundingClientRect().top;
  if (over > 0 && room > 0) scroller.scrollBy(0, Math.min(over, room));
}

// bindFocusClear —— runs revealFocused on every focus move inside #admin-content. Returns the
// unbind for a useEffect cleanup.
export function bindFocusClear(): () => void {
  const scroller = document.getElementById('admin-content');
  const onFocus = () => requestAnimationFrame(revealFocused);
  scroller?.addEventListener('focusin', onFocus);
  return () => scroller?.removeEventListener('focusin', onFocus);
}
