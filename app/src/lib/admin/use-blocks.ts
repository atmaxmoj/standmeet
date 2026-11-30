// use-blocks —— the data layer for the admin panel's block list.
//
// One fetched resource (GET /api/admin/blocks, lists every block +
// supplier + skill) + two mutations (PATCH the owner-enable toggle, DELETE
// for owner-origin only). Follows the createResourceStore + facade shape used
// by the other admin hooks, refreshing after a mutation to get the latest.

'use client';

import { useEffect } from 'react';
import { z } from 'zod';

import { adminAPI } from '@/lib/api/admin';
import { createResourceStore } from '@/lib/state/create-resource-store';
import type { ResourceStatus } from '@/lib/state/status';

// ─── schema ────────────────────────────────────────────────────

const BlockDependencySchema = z.object({
  name: z.string(),
  connected: z.boolean(),
});

const BlockRowSchema = z.object({
  id: z.string(),
  // title —— human-readable display name (the #109/#110 dock button dropdown label). Absent if the block didn't declare one.
  title: z.string().optional(),
  // Every origin the registry has (backend/internal/plugin/registry/origin.go). "marketplace" was
  // missing, so one block installed from the marketplace failed the whole list's parse and the
  // panel read "couldn't load" for every block (block-panel-lists-all, 2026-11-25).
  origin: z.enum(['builtin', 'managed', 'owner', 'marketplace']),
  kind: z.enum(['block', 'supplier', 'skill']),
  enabled: z.boolean(),
  deletable: z.boolean(),
  // grants —— what this block reaches, by name (today: "net"). Only what it HAS: a
  // block with no network carries an empty list, because omission fails closed and
  // there is no "net: off" to render. Optional so a surface that predates the field
  // still parses rather than blanking the whole panel ([[zod-unknown-is-not-optional]]).
  grants: z.array(z.string()).optional(),
  dependency: BlockDependencySchema.optional(),
});
export type BlockRow = z.infer<typeof BlockRowSchema>;

// blockLabel — what a block is called on screen: its title, else its id. A built-in block's id
// reads like a sentence (`mail.send`); an owner-written skill's id is a UUID, and its title is the
// name it already has on /admin/skills. Every place that names a block uses this one.
export function blockLabel(row: BlockRow): string {
  return row.title === undefined || row.title === '' ? row.id : row.title;
}

// blockLabelOf — the same for an id that may not be in the rows (not loaded yet): the id itself.
export function blockLabelOf(rows: readonly BlockRow[], id: string): string {
  const row = rows.find((r) => r.id === id);
  return row === undefined ? id : blockLabel(row);
}

const BlocksRespSchema = z.object({
  blocks: z.array(BlockRowSchema),
});

const ConfigurableRespSchema = z.object({ blocks: z.array(z.string()).nullish() });

// ─── store ─────────────────────────────────────────────────────

const blocksStore = createResourceStore<BlockRow[]>({
  name: 'blocks',
  fetcher: () => adminAPI.get('/blocks', BlocksRespSchema).then((r) => r.blocks),
});

// refreshBlocks —— re-read the list from outside React.
//
// Installing a block adds a row, and the code that installs one lives in a
// different hook. Without this the block is installed, mounted and working, and simply
// missing from the only list that could put it in a bundle until the owner reloads.
//
// configurableStore —— the ids of the blocks that declare settings (GET /blocks/config). A block
// not in this list has no settings, so its row offers no "settings" button: opening one used to
// show the backend's "no such configurable block" over an empty panel.
const configurableStore = createResourceStore<readonly string[]>({
  name: 'blocks-configurable',
  fetcher: () => adminAPI.get('/blocks/config', ConfigurableRespSchema).then((r) => r.blocks ?? []),
});

export function useConfigurableBlocks(): readonly string[] {
  const { data, ensureLoaded } = configurableStore();
  useEffect(() => { void ensureLoaded(); }, [ensureLoaded]);
  return data ?? [];
}

// Exported as a function rather than by handing out the store: the one thing another
// module needs is "the list is stale, go again", and a store handle would also let it
// write, which is how two hooks end up disagreeing about the same rows.
// The settings list goes again with it: a newly installed block that declares settings must get
// its "settings" button without a reload.
export async function refreshBlocks(): Promise<void> {
  await Promise.all([blocksStore.getState().refresh(), configurableStore.getState().refresh()]);
}

// ─── facade ────────────────────────────────────────────────────

export interface BlocksHook {
  rows: readonly BlockRow[];
  status: ResourceStatus;
  ensureLoaded: () => Promise<void>;
  setEnabled: (id: string, enabled: boolean) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

export function useBlocks(): BlocksHook {
  const { data, status, ensureLoaded, refresh, refreshSilent, mutate } = blocksStore();
  return {
    rows: data ?? [],
    status,
    ensureLoaded,
    // Optimistic: the switch moves at once; a refused PATCH puts it back and rethrows for the
    // caller's error report. A quiet re-read afterwards picks up what the server derived.
    setEnabled: async (id, enabled) => {
      mutate((prev) => withEnabled(prev, id, enabled));
      try {
        await adminAPI.patchVoid(`/blocks/${encodeURIComponent(id)}`, { enabled });
      } catch (e) {
        mutate((prev) => withEnabled(prev, id, !enabled));
        throw e;
      }
      await refreshSilent();
    },
    remove: async (id) => {
      await adminAPI.deleteVoid(`/blocks/${encodeURIComponent(id)}`);
      await refresh();
    },
  };
}

function withEnabled(rows: BlockRow[] | undefined, id: string, enabled: boolean): BlockRow[] {
  return (rows ?? []).map((r) => (r.id === id ? { ...r, enabled } : r));
}

// ─── view helpers ──────────────────────────────────────────────

// dependencyHint —— plain-language hint when a seam dependency isn't met (calendar.book needs a
// calendar connected). `t` is the caller's adminIntegrations.blockPanel translator (P-i18n).
export function dependencyHint(
  row: BlockRow, t: (key: 'needsDependency', values: { name: string }) => string,
): string | null {
  if (!row.dependency || row.dependency.connected) return null;
  return t('needsDependency', { name: row.dependency.name });
}
