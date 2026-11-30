// ListPane —— the three outcomes of "one list" in admin: still loading / failed to load /
// loaded (possibly empty).
//
// **Why this must be a component, not a discipline** (F-N-7).
//
// Every section used to write its own `hook.list.length === 0 ? <empty/> : <list/>`. That line
// misses a third outcome: after a load fails, the list is also an empty array, so **failure
// wears the empty state's clothes**. Driven for real in prod, this looked like `/admin/roles`
// printing "No roles yet — public is normally seeded on owner claim." while that instance had
// three roles; `/admin/ip-bans` was worse still — "No IPs banned. The public surface is open."
//
// An empty state states **a fact about the world**, and it always points at an action (`+ NEW
// ROLE`). Saying it during a failure leads the owner to act on a configuration they never
// actually read.
//
// The product **already has examples done right** (`CodeCorpusConfig`'s `CorpusLoadFailed`,
// `BlockPanel` checking `status === 'error'`) — done right by **hand-writing the third
// state**. And hand-writing it means the next section will miss it again: a check that depends
// on someone remembering is a responsibility class
// ([[structure-means-no-responsibility-class]]). So the ordering is **welded into one place**
// here: error is checked before `count === 0`, making it structurally impossible for the empty
// state to grow out of a failure ([[reframes-tasks-into-enforced-invariants]]).
//
// Paired gate: `check-one-empty-state.sh` — no hand-written
// "`length === 0` -> empty state" may appear in an admin section again.

'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState, type ReactNode } from 'react';

import { CardGridSkeleton } from '@/components/skeletons/CardGridSkeleton';
import type { ResourceStatus } from '@/lib/state/status';

// isPending —— hasn't loaded yet. `idle` counts too: ensureLoaded hasn't fired, and the screen
// shouldn't draw any conclusion yet.
function isPending(status: ResourceStatus): boolean {
  return status === 'idle' || status === 'loading';
}

export function ListPane({ status, count, empty, skeleton, children }: {
  status: ResourceStatus;
  // count —— the number of items loaded. **Not** the length of children: the empty state is
  // decided by the data, not by what got rendered.
  count: number;
  empty: ReactNode;
  skeleton?: ReactNode;
  children: ReactNode;
}) {
  // The loading and failed states share one LoadRegion at one place in the tree, so React keeps the
  // same role="status" node from the first load on and a failure is announced when it replaces the
  // skeleton (MWG accessible-error-announcement: a region that is shown, not changed, is not read).
  return showsRows(status, count)
    ? <LoadedPane count={count} empty={empty}>{children}</LoadedPane>
    : <LoadRegion><NotLoaded status={status} skeleton={skeleton} /></LoadRegion>;
}

// showsRows —— the skeleton is for the first load only. A list that already shows rows keeps them
// while it reloads after a write, and the new rows replace them in place: React keeps their DOM by
// key, so scroll and focus (focus-after-remove's next row) survive the reload.
function showsRows(status: ResourceStatus, count: number): boolean {
  return status === 'ready' || (status === 'loading' && count > 0);
}

// NotLoaded —— still loading (the skeleton) or failed (the sentence): `ready` never reaches here.
function NotLoaded({ status, skeleton }: { status: ResourceStatus; skeleton?: ReactNode }) {
  return isPending(status) ? (skeleton ?? <CardGridSkeleton />) : <SectionLoadFailed />;
}

// LoadRegion —— the one live region for a list's "loading…" and "failed" states. A section that
// hand-writes its own loading/error branches puts both inside a LoadRegion at the same position,
// so the node is mounted from the loading state on and the error text changes inside it.
export function LoadRegion({ children }: { children: ReactNode }) {
  return <div role="status" className="col-span-full">{children}</div>;
}

// LoadHold —— the place a late block keeps while its first load runs (`.sm-hold`, globals.css): the
// blocks after it wait, so the block never pushes them down when it lands. Gone once loaded or failed.
export function LoadHold({ status }: { status: ResourceStatus }) {
  return <LoadSlot pending={isPending(status)} failed={status === 'error'} />;
}

// LoadSlot —— a late block's slot through its first load: the hold while it runs; once it settles,
// nothing (loaded) or the friendly "did not load" line (failed), and the blocks after it come back.
// One LoadRegion (role=status), mounted from the first render, so a failure is announced.
export function LoadSlot({ pending, failed }: { pending: boolean; failed: boolean }) {
  return (
    <LoadRegion>
      <Hold when={pending} />
      {failed ? <SectionLoadFailed /> : null}
    </LoadRegion>
  );
}

// Hold —— the bare place-keeper (LoadSlot wraps it with the failed line).
function Hold({ when }: { when: boolean }) {
  return when ? <div className="sm-hold col-span-full" /> : null;
}

// HoldSkeleton —— a list skeleton that is also the place-keeper: pass it as ListPane's `skeleton`
// when blocks follow the list, so they wait for it. Without children it is the default skeleton.
export function HoldSkeleton({ children }: { children?: ReactNode }) {
  return <div className="sm-hold">{children ?? <CardGridSkeleton />}</div>;
}

// useFirstLoad —— true until every given status has settled once (ready or failed), then never
// again: a re-read after a write is not a first load, so the rows on screen stay put.
export function useFirstLoad(statuses: readonly ResourceStatus[]): boolean {
  const pending = statuses.some(isPending);
  const [settled, setSettled] = useState(false);
  useEffect(() => { pending || setSettled(true); }, [pending]);
  return pending && !settled;
}

// LoadedPane —— the outcome once loading succeeds. A failure never reaches here (ListPane checks
// error before count), so the empty state cannot grow out of a failure.
function LoadedPane({ count, empty, children }: {
  count: number;
  empty: ReactNode;
  children: ReactNode;
}) {
  return count === 0 ? empty : children;
}

// SectionLoadFailed —— one sentence, one place. The wording must **name the misreading
// directly**: when a piece is missing in front of the owner, the default reading is "so there
// is none" — this sentence has to say plainly "this isn't 'none', it's 'unknown'".
// No HTTP verbs / status codes / internal paths allowed (pinned by the
// `admin-load-failure-not-empty` guard).
function SectionLoadFailed() {
  const t = useTranslations('adminShell.listPane');
  return (
    <p
      data-testid="section-load-failed"
      className="col-span-full font-serif text-body italic text-(--color-accent)"
    >
      {t('loadFailed')}
    </p>
  );
}
