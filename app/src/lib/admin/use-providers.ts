// use-providers —— the owner's provider registry (/admin/providers).
//
// One registry per owner, one of whose entries is the **default**. A code
// and a role can each point at one, resolved in order `byoai > code > role >
// default`. Deleting a referenced entry doesn't require unlinking it first —
// the reference goes null and falls back to the default on read; the default
// entry itself can't be deleted (backend returns 409), and this file doesn't
// pre-judge that — the human-readable message comes from the backend.
//
// The key is write-only, never read back: create sends the plaintext key, the list only ever shows key_configured.

import { useEffect } from 'react';

import { z } from 'zod';

import { adminAPI } from '@/lib/api/admin';
import { createResourceStore, useResource } from '@/lib/state/create-resource-store';
import type { ResourceStatus } from '@/lib/state/status';

const ProviderHealthSchema = z.object({
  state: z.string(),
  detail: z.string(),
  checked_at: z.string().nullable(),
});

export const ProviderViewSchema = z.object({
  id: z.string(),
  label: z.string(),
  provider: z.string(),
  endpoint: z.string(),
  model: z.string(),
  key_configured: z.boolean(),
  is_default: z.boolean(),
  // gas_tokens —— **how much was added** to this tank; null = unmetered (#7).
  gas_tokens: z.number().nullable(),
  // gas_remaining —— how much is left (derived on read, no counter column). null = unmetered.
  gas_remaining: z.number().nullable(),
  // gas_refill_cron —— auto-refill schedule (5-field cron or @daily/@hourly/@weekly, UTC).
  // '' = manual pool (never auto-refills). The backend omitempty-free default is '', but tolerate
  // absence for forward-compat.
  gas_refill_cron: z.string().default(''),
  // health —— whether this provider answers, as last seen by a visitor's turn or by a check.
  // state: 'ok', 'failing' (it refused for credit or for the key), '' (never settled).
  // detail: the provider's own answer. checked_at: null = never checked.
  health: ProviderHealthSchema.default({ state: '', detail: '', checked_at: null }),
});
export type ProviderView = z.infer<typeof ProviderViewSchema>;

// healthLine —— which sentence says a provider's health: it refused, it was never checked, it
// answered, or the last check could not tell.
export type HealthLine = 'healthFailing' | 'healthNever' | 'healthOk' | 'healthUnsettled';

const LINE_BY_STATE: Record<string, HealthLine> = { failing: 'healthFailing', ok: 'healthOk' };

const neverChecked = (h: ProviderView['health']): boolean =>
  h.state !== 'failing' && h.checked_at === null;

export function healthLine(h: ProviderView['health']): HealthLine {
  return neverChecked(h) ? 'healthNever' : (LINE_BY_STATE[h.state] ?? 'healthUnsettled');
}

export interface CreateProviderInput {
  label: string;
  provider: string;
  endpoint: string;
  model: string;
  key: string;
  is_default?: boolean;
}

export interface ProvidersHook {
  status: ResourceStatus;
  providers: readonly ProviderView[];
  error: string | null;
  refresh: () => Promise<void>;
  createProvider: (input: CreateProviderInput) => Promise<ProviderView>;
  setDefaultProvider: (id: string) => Promise<void>;
  deleteProvider: (id: string) => Promise<void>;
  setGas: (id: string, tokens: number | null) => Promise<void>;
  setRefillCron: (id: string, cron: string) => Promise<void>;
  probe: (id: string) => Promise<void>;
}

export const providersStore = createResourceStore<ProviderView[]>({
  name: 'providers',
  fetcher: () => adminAPI.get('/providers/', z.array(ProviderViewSchema)),
});

export function useProviders(): ProvidersHook {
  const r = useResource(providersStore);
  const ensureLoaded = r.ensureLoaded;
  useEffect(() => { void ensureLoaded(); }, [ensureLoaded]);
  return {
    status: r.status,
    providers: r.data ?? [],
    error: r.error,
    refresh: providersStore.getState().refresh,
    createProvider,
    setDefaultProvider,
    deleteProvider,
    setGas,
    setRefillCron,
    probe,
  };
}

// probe —— check one provider now: the instance sends it one one-token request and returns the
// health it recorded.
async function probe(id: string): Promise<void> {
  const out = await adminAPI.post(
    `/providers/${id}/probe`, {}, z.object({ health: ProviderHealthSchema }),
  );
  providersStore.getState().mutate((prev) =>
    (prev ?? []).map((p) => p.id === id ? { ...p, health: out.health } : p));
}

// The mutation throws: the caller finishes up with useAction (success toast / failure report).

async function createProvider(input: CreateProviderInput): Promise<ProviderView> {
  const created = await adminAPI.post('/providers/', input, ProviderViewSchema);
  // If the newly created entry becomes the default, the previous one no
  // longer is — update both locally so the list never shows two defaults.
  providersStore.getState().mutate((prev) =>
    [...clearDefaultIf(created.is_default, prev ?? []), created]);
  return created;
}

// setDefaultProvider —— the backend returns {ok:true}, not the row itself; so this moves the flag locally.
async function setDefaultProvider(id: string): Promise<void> {
  await adminAPI.postVoid(`/providers/${id}/default`, {});
  providersStore.getState().mutate((prev) =>
    (prev ?? []).map((p) => ({ ...p, is_default: p.id === id })));
}

async function deleteProvider(id: string): Promise<void> {
  await adminAPI.deleteVoid(`/providers/${id}`);
  providersStore.getState().mutate((prev) => (prev ?? []).filter((p) => p.id !== id));
}

// setGas —— add fuel / remove the meter. null = unmetered (removes the meter from this tank).
async function setGas(id: string, tokens: number | null): Promise<void> {
  const updated = await adminAPI.patch(
    `/providers/${id}`, { gas_tokens: tokens }, ProviderViewSchema,
  );
  providersStore.getState().mutate((prev) =>
    (prev ?? []).map((p) => p.id === updated.id ? updated : p));
}

// setRefillCron —— set (or clear, with '') the auto-refill schedule on a tank.
async function setRefillCron(id: string, cron: string): Promise<void> {
  const updated = await adminAPI.patch(
    `/providers/${id}`, { gas_refill_cron: cron }, ProviderViewSchema,
  );
  providersStore.getState().mutate((prev) =>
    (prev ?? []).map((p) => p.id === updated.id ? updated : p));
}

function clearDefaultIf(
  moved: boolean, rows: readonly ProviderView[],
): ProviderView[] {
  return moved ? rows.map((p) => ({ ...p, is_default: false })) : [...rows];
}
