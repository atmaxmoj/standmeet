// Toggle —— an iOS-style on/off switch: a pill track with a knob that slides to the right when on.
// role="switch" + aria-checked so it reads as a toggle to assistive tech and to tests. The visible
// state is the knob position + the track fill (no text). Extracted from BlockPanel's enable
// toggle so the same switch is used everywhere a boolean is flipped in place.

'use client';

import { usePending } from '@/lib/ui/use-pending';

function trackClass(on: boolean, disabled: boolean): string {
  const tint = on
    ? 'bg-(--color-ink) border-(--color-ink)'
    : 'bg-transparent border-(--color-muted)';
  const cursor = disabled ? ' opacity-40 cursor-not-allowed' : ' cursor-pointer';
  return `sm-toggle sm-toggle-track relative h-5 w-9 shrink-0 rounded-full border transition-colors aria-busy:opacity-60 aria-busy:cursor-progress ${HIT}${tint}${cursor}`;
}

// The 36×20 track is too small to hit. A ::before widens the hit area while the drawing stays the
// same size: on a touch screen 12px above and below and 8px to the left (44×44), with a fine pointer
// 2px above and below (36×24, the WCAG 2.5.8 minimum). It never reaches past the right edge, so it
// does not widen the row it sits in.
const HIT = 'before:absolute before:content-[\'\'] before:right-0 '
  + 'pointer-fine:before:-inset-y-0.5 pointer-fine:before:left-0 '
  + 'pointer-coarse:before:-inset-y-3 pointer-coarse:before:-left-2 ';

// The knob sits at left-0.5 and moves 16px right (translate-x-4) when on (a 9-wide track, 3.5-wide
// knob). It animates translate, not left, so the slide stays on the compositor. The slide runs only
// without a reduced-motion preference (MWG motion); otherwise the knob jumps.
function knobClass(on: boolean): string {
  const pos = on ? 'translate-x-4 bg-(--color-paper)' : 'bg-(--color-muted)';
  return `sm-toggle-knob absolute top-0.5 left-0.5 h-3.5 w-3.5 rounded-full motion-safe:transition-[translate,background-color] ${pos}`;
}

// Pending (lib/ui/use-pending): an onToggle that returns its promise keeps the switch aria-busy until
// it settles, and a repeat press meanwhile is ignored. A caller that tracks its own flag passes `busy`.
// The track draws busy with aria-busy: utilities, not sm-pending: its trailing "…" has no room here.
// describedBy —— the id of the visible line that says why the switch is locked (or what it does); a
// disabled switch always names its reason this way.
// labelledBy —— the id of the visible label beside the switch. A switch with a visible label is named
// by it (aria-labelledby), never by a copied `label`. `label` is only for a switch with no visible text.
export function Toggle({ on, onToggle, label, labelledBy, testid, disabled = false, busy, describedBy }: {
  on: boolean;
  onToggle: () => unknown;
  label?: string;
  labelledBy?: string;
  testid?: string;
  disabled?: boolean;
  busy?: boolean;
  describedBy?: string;
}) {
  const pending = usePending(busy);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={labelledBy ? undefined : label}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      disabled={disabled}
      data-testid={testid}
      {...pending.props(onToggle)}
      className={trackClass(on, disabled)}
    >
      <span className={knobClass(on)} />
    </button>
  );
}
