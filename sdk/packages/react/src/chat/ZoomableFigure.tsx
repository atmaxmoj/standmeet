// ZoomableFigure —— a rendered diagram (mermaid, TikZ) in an answer, with a button in its top-right
// corner that opens it large in the middle of the screen. A diagram sized to a chat column (a rail,
// a phone dock) is often too small to read (owner, 2026-09-30).
//
// The large view grows out of the diagram itself: the stage is laid out at its final place, then
// animated from the figure's own box (FLIP — first, last, invert, play), and it shrinks back into it
// on close. Motion is skipped for a visitor who asks the system for reduced motion.
//
// The SVG is the same string the figure shows; the overlay is a modal <dialog> in the top layer, so
// no transformed or clipped ancestor (the rail's scroll box, the dock panel) can hold it inside itself.

'use client';

import { useCallback, useLayoutEffect, useRef, useState } from 'react';

import { useChatT } from '../i18n.js';

const DURATION_MS = 280;
const EASING = 'cubic-bezier(.22,1,.36,1)';

export function ZoomableFigure({ svg, className, testid }: {
  svg: string; className: string; testid: string;
}): React.ReactElement {
  const t = useChatT('transcript');
  const bodyRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  // On close, focus returns to the button that opened the large view (the overlay held it).
  const onClosed = useCallback(() => { setOpen(false); zoomRef.current?.focus(); }, []);
  return (
    <div className={`smc-figure ${className}`} data-figure-kind={className} data-testid={testid}>
      <button
        ref={zoomRef}
        type="button" className="smc-figure-zoom" data-testid="figure-zoom"
        aria-label={t('enlargeDiagram')} title={t('enlargeDiagram')}
        onClick={() => setOpen(true)}
      >
        <span aria-hidden="true">⤢</span>
      </button>
      <div ref={bodyRef} className="smc-figure-body" dangerouslySetInnerHTML={{ __html: svg }} />
      {open && <ZoomOverlay svg={svg} kind={className} from={bodyRef} onClosed={onClosed} />}
    </div>
  );
}

// ZoomOverlay —— a native modal <dialog> (MWG W2): showModal() puts it in the top layer (no
// transformed or clipped ancestor can hold it), makes the page inert, keeps focus inside and
// handles Esc. Esc (`cancel`) and a click off the diagram both play the shrink before closing.
function ZoomOverlay({ svg, kind, from, onClosed }: {
  svg: string; kind: string; from: React.RefObject<HTMLDivElement | null>; onClosed: () => void;
}): React.ReactElement {
  const t = useChatT('transcript');
  const dialogRef = useRef<HTMLDialogElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const closing = useRef(false);

  // Open: showModal moves focus onto the dialog's first control (close), then the stage plays
  // from the figure's box to its own place.
  useLayoutEffect(() => {
    const d = dialogRef.current;
    if (d !== null && !d.open) d.showModal();
    void play(dialogRef.current, stageRef.current, from.current, 'open');
  }, [from]);

  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    void play(dialogRef.current, stageRef.current, from.current, 'close').then(onClosed);
  }, [from, onClosed]);

  return (
    <dialog
      ref={dialogRef} className="smc-zoom" data-testid="figure-zoom-overlay"
      aria-label={t('enlargeDiagram')}
      onCancel={(e) => { e.preventDefault(); close(); }}
      onClick={(e) => { (e.target === e.currentTarget) && close(); }}
    >
      <button type="button" className="smc-zoom-close smc-g-close" aria-label={t('closeDiagram')} onClick={close} />
      <div
        ref={stageRef} className="smc-zoom-stage" data-figure-kind={kind}
        dangerouslySetInnerHTML={{ __html: svg }}
      />
    </dialog>
  );
}

// play —— the FLIP step. The stage already sits at its large place; the keyframe that matches the
// figure's box is computed from both boxes, so the diagram visibly grows out of (and back into) the
// spot it was read in. Resolves when the motion ends (at once with reduced motion or no WAAPI).
function play(
  backdrop: HTMLElement | null, stage: HTMLElement | null, figure: HTMLElement | null,
  dir: 'open' | 'close',
): Promise<void> {
  if (backdrop === null || stage === null || figure === null || !animatable(stage)) return Promise.resolve();
  const src = figure.getBoundingClientRect();
  const dst = stage.getBoundingClientRect();
  const scale = dst.width > 0 ? src.width / dst.width : 1;
  const dx = src.left + src.width / 2 - (dst.left + dst.width / 2);
  const dy = src.top + src.height / 2 - (dst.top + dst.height / 2);
  const small = { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: 0.6 };
  const large = { transform: 'none', opacity: 1 };
  const frames = dir === 'open' ? [small, large] : [large, small];
  const shade = dir === 'open' ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }];
  const opts: KeyframeAnimationOptions = { duration: DURATION_MS, easing: EASING, fill: 'forwards' };
  backdrop.animate(shade, opts);
  return stage.animate(frames, opts).finished.then(() => undefined, () => undefined);
}

function animatable(el: HTMLElement): boolean {
  try {
    return typeof el.animate === 'function'
      && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}
