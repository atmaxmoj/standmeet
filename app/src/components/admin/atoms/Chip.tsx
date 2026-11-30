// Chip —— mono lowercase small tag, clickable toggle. Used for tags / scopes.

import type { MouseEventHandler, ReactNode } from 'react';

import { resolveChipClass, type ChipTone } from '@/lib/admin/chip-styles';

type Props = {
  children: ReactNode;
  tone?: ChipTone;
  active?: boolean;
  onClick?: MouseEventHandler<HTMLButtonElement>;
  title?: string;
  testid?: string;
  // busy —— a clickable chip whose write is in flight: aria-busy + the shared .sm-pending look.
  busy?: boolean;
  // expanded —— a chip that shows or hides a panel is a disclosure: aria-expanded replaces aria-pressed.
  expanded?: boolean;
};

export function Chip(props: Props) {
  const cls = resolveChipClass(props.tone, props.active, Boolean(props.onClick));
  return props.onClick
    ? (
      <ChipButton
        onClick={props.onClick} title={props.title} cls={cls} testid={props.testid}
        pressed={props.active} busy={props.busy} expanded={props.expanded}
      >
        {props.children}
      </ChipButton>
    )
    : <ChipSpan title={props.title} cls={cls}>{props.children}</ChipSpan>;
}

// A clickable chip is a toggle: aria-pressed says which one is on (screen readers, and tests).
function ChipButton({
  onClick, title, cls, testid, pressed, busy, expanded, children,
}: {
  onClick: MouseEventHandler<HTMLButtonElement>; title?: string; cls: string; testid?: string;
  pressed?: boolean; busy?: boolean; expanded?: boolean; children: ReactNode;
}) {
  return (
    <button
      type="button" onClick={onClick} title={title} data-testid={testid}
      // A clickable chip's cls already carries sm-hit; it is spelled here so a scan of the tag sees it.
      className={`sm-hit ${busy === undefined ? cls : `${cls} sm-pending`}`}
      aria-pressed={expanded === undefined ? pressed : undefined} aria-expanded={expanded} aria-busy={busy}
    >
      {children}
    </button>
  );
}

function ChipSpan({ title, cls, children }: { title?: string; cls: string; children: ReactNode }) {
  return <span title={title} className={cls}>{children}</span>;
}
