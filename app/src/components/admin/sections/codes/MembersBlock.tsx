// MembersBlock — the "members" disclosure block at the bottom of CodeCard.
//
// The owner clicks "members ↓" to expand every visitor under this code (sorted by
// last_seen), read-only. Revoke operates at the AccessCode level (the revoke button at the
// top of the card), not on an individual member — a member is just the (code, name)
// footprint left behind, not a separately manageable entity.

'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState, type RefObject } from 'react';

import { LoadMore } from '@/components/admin/LoadMore';
import { useMembers, type MembersHook } from '@/lib/admin/use-members';
import type { MemberView } from '@/lib/admin/use-codes';

type Props = { codeID: string; code: string };

// The list floats over the card (owner: "做成 floating，别影响 code 页布局；下面的东西不能变位置"). It
// is a native popover="auto" opened by the toggle (popoverTarget): Esc and a tap outside close it, it
// sits on the top layer, and CSS anchor positioning puts it under the toggle (.sm-members-panel,
// sm-atoms.css); without anchor positioning it is a bar near the window's bottom edge, as HelpTip's
// line is. `open` follows the popover's own toggle event, so aria-expanded and the fetch are
// always what the browser shows.
export function MembersBlock({ codeID, code }: Props) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const open = usePopoverOpen(panelRef);
  const panelId = useId();
  const hook = useMembers(codeID, open);
  return (
    <div>
      <ToggleBtn open={open} panelId={panelId} code={code} />
      {/* No display utility here: the UA's [popover]:not(:popover-open) { display: none } must win. */}
      <div
        id={panelId}
        ref={panelRef}
        popover="auto"
        data-testid={`members-panel-${code}`}
        className="sm-members-panel min-w-48 max-w-72 max-h-80 overflow-y-auto bg-(--color-paper) border border-(--color-rule) rounded-sm shadow-lg p-3"
      >
        {open ? <MembersList hook={hook} code={code} /> : null}
      </div>
    </div>
  );
}

// usePopoverOpen —— the popover's open state from its native `toggle` event (one pattern with the
// SDK's LangSwitch, which also runs on React 18, where onToggle never fires for popovers).
function usePopoverOpen(ref: RefObject<HTMLElement | null>): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    const sync = () => setOpen(el?.matches(':popover-open') ?? false);
    el?.addEventListener('toggle', sync);
    return () => el?.removeEventListener('toggle', sync);
  }, [ref]);
  return open;
}

// The name stays "members"; aria-expanded carries open/closed, and sm-g-menu draws ▾ / ▴ from it.
function ToggleBtn({
  open, panelId, code,
}: { open: boolean; panelId: string; code: string }) {
  const t = useTranslations('adminAccess');
  return (
    <button
      type="button"
      popoverTarget={panelId}
      data-testid={`members-toggle-${code}`}
      aria-expanded={open}
      className="sm-hit inline-flex items-center mono text-meta tracking-[0.14em] uppercase text-(--color-muted) hover:text-(--color-ink)"
    >
      <span className="sm-g-menu">{t('members.toggle')}</span>
    </button>
  );
}

function MembersList({ hook, code }: { hook: MembersHook; code: string }) {
  const s = hook.state;
  return s.kind === 'ready'
    ? <><Rows members={s.members} code={code} /><LoadMore page={hook.page} testid={`members-load-more-${code}`} /></>
    : <NonReadyState state={s} />;
}

// Mounted from the first load (role="status"); a failure replaces the "loading" text inside it.
function NonReadyState({ state }: { state: MembersHook['state'] }) {
  return (
    <div role="status">
      {state.kind === 'loading' ? <Loading />
        : state.kind === 'error' ? <ErrorMsg msg={state.message} />
        : null}
    </div>
  );
}

function Loading() {
  const t = useTranslations('adminAccess');
  return <p className="mono text-meta text-(--color-faint) mt-2">{t('members.loading')}</p>;
}

function ErrorMsg({ msg }: { msg: string }) {
  return <p className="mono text-meta text-(--color-accent) mt-2">{msg}</p>;
}

function Rows({
  members, code,
}: { members: readonly MemberView[]; code: string }) {
  return members.length === 0
    ? <NoMembers />
    : (
      <ul className="mt-2 space-y-1" data-testid={`members-list-${code}`}>
        {members.map((m) => <MemberRow key={m.id} m={m} />)}
      </ul>
    );
}

function NoMembers() {
  const t = useTranslations('adminAccess');
  return (
    <p className="mono text-meta text-(--color-faint) mt-2">
      {t('members.none')}
    </p>
  );
}

function AnonymousName() {
  const t = useTranslations('adminAccess');
  return <i>{t('members.anonymous')}</i>;
}

function MemberRow({ m }: { m: MemberView }) {
  return (
    <li
      data-testid={`member-row-${m.id}`}
      className="font-serif text-small py-1 border-b border-(--color-rule)/40"
    >
      <span className="min-w-0 truncate">
        {m.display_name || <AnonymousName />}
      </span>
    </li>
  );
}
