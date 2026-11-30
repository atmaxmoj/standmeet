// deferred-delete —— an essay delete works like a draft discard (DraftsSection): the card leaves at
// once and a toast offers RESTORE; no question first. Writings have no trash on the server, so the
// DELETE is sent only when the toast's time runs out without a restore, on this page or any other.
// ponytail: the timer mirrors the toast's TTL; an onExpire hook on ToastAction would tie them exactly.

import { useTranslations } from 'next-intl';
import { create } from 'zustand';

import { useToast } from '@/lib/ui/toast';
import { useAction } from '@/lib/ui/use-action';

// DELETE_DELAY_MS —— how long the RESTORE toast stays (lib/ui/toast ACTION_TTL_MS). The DELETE waits
// as long, and longer while the owner is on the toaster (pointer over it, or focus inside it).
const DELETE_DELAY_MS = 10_000;

// Pending deletes live at module scope, like the toaster (app/layout.tsx), so a delete outlives
// this page: RESTORE works from any page until the timer ends.
// `hidden` maps each waiting id to whether that essay is published, so the header count can drop
// the right total (published or drafts) before the server has heard of the delete.
export type HiddenWritings = ReadonlyMap<string, boolean>;
const pendingDeletes = create<{ hidden: HiddenWritings }>(() => ({ hidden: new Map() }));
const deleteTimers = new Map<string, ReturnType<typeof setTimeout>>();

function toasterInUse(): boolean {
  const region = document.querySelector('[data-testid="toaster"]');
  return region !== null && (region.contains(document.activeElement) || region.matches(':hover'));
}

function hideWriting(id: string, published: boolean) {
  pendingDeletes.setState(({ hidden }) => ({ hidden: new Map([...hidden, [id, published]]) }));
}

function unhideWriting(id: string) {
  pendingDeletes.setState(({ hidden }) => ({ hidden: new Map([...hidden].filter(([x]) => x !== id)) }));
}

// useHiddenWritings —— the essays waiting for their DELETE, for every view that lists or counts them.
export function useHiddenWritings(): HiddenWritings {
  return pendingDeletes((s) => s.hidden);
}

function scheduleDelete(id: string, commit: (id: string) => void) {
  const tick = () => (toasterInUse() ? scheduleDelete(id, commit) : commit(id));
  deleteTimers.set(id, setTimeout(tick, DELETE_DELAY_MS));
}

function restoreWriting(id: string) {
  clearTimeout(deleteTimers.get(id));
  deleteTimers.delete(id);
  unhideWriting(id);
}

// useDeferredDelete —— `hidden` is the ids waiting for their DELETE (the list leaves them out);
// `start(id, published)` hides one and offers RESTORE. `remove` sends the real DELETE.
export function useDeferredDelete(remove: (id: string) => Promise<void>) {
  const tt = useTranslations('adminCorpus.toast');
  const tr = useTranslations('adminCorpus.trash');
  const toast = useToast();
  const run = useAction();
  const hidden = useHiddenWritings();
  const commit = (id: string) => {
    deleteTimers.delete(id);
    void run(() => remove(id), { key: `writing-delete-${id}` }).finally(() => unhideWriting(id));
  };
  const start = (id: string, published: boolean) => {
    hideWriting(id, published);
    scheduleDelete(id, commit);
    toast.success(tt('writingDeleted'), { label: tr('restore'), onClick: () => restoreWriting(id) });
  };
  return { hidden, start };
}
