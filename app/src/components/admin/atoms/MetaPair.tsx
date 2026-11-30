// MetaPair —— horizontal key-value pair: mono uppercase label + serif content.

import type { ReactNode } from 'react';

type Props = {
  // label is a ReactNode (not just string) so a pair can carry an inline help "?" dot beside its name.
  label: ReactNode;
  children: ReactNode;
  className?: string;
};

export function MetaPair({ label, children, className = '' }: Props) {
  return (
    <div className={className}>
      <div className="mono text-meta tracking-[0.14em] uppercase text-(--color-muted) mb-2">
        {label}
      </div>
      <div className="font-serif text-(--color-ink) text-body">{children}</div>
    </div>
  );
}
