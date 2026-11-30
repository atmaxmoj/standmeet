// WritingsScrollLoader —— IntersectionObserver sentinel at the bottom of
// /writings; when visible and there's a next page, it triggers
// store.loadMore. The status text ("scroll for more" / "loading…" /
// "end of archive") keeps that logic out of the main component.

'use client';

import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';

interface Props {
  done: boolean;
  loading: boolean;
  onHit: () => void;
}

export function WritingsScrollLoader({ done, loading, onHit }: Props) {
  const t = useTranslations('writings.index');
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  useIntersectionTrigger(sentinelRef, !done && !loading, onHit);
  return (
    // Left-aligned: a centred line starts on no column line.
    <div className="mt-12">
      <div
        ref={sentinelRef}
        data-testid="writings-scroll-sentinel"
        className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted)"
      >
        {t(loadingKey(done, loading))}
      </div>
    </div>
  );
}

function loadingKey(done: boolean, loading: boolean): 'scrollLoading' | 'scrollEnd' | 'scrollMore' {
  return loading ? 'scrollLoading' : done ? 'scrollEnd' : 'scrollMore';
}

function useIntersectionTrigger(
  ref: React.RefObject<HTMLDivElement | null>,
  active: boolean,
  onHit: () => void,
) {
  useEffect(() => {
    const node = ref.current;
    return node && active ? observeNode(node, onHit) : undefined;
  }, [ref, active, onHit]);
}

function observeNode(node: HTMLDivElement, onHit: () => void): () => void {
  const io = new IntersectionObserver((entries) => {
    entries[0]?.isIntersecting && onHit();
  });
  io.observe(node);
  return () => io.disconnect();
}
