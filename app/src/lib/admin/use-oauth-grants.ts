// use-oauth-grants —— the hosted apps the owner connected by signing in (OAuth grants;
// docs/design/mcp-oauth-connector.md, section 8). Keys are local programs, grants are hosted
// apps: together they answer "what can reach my instance".

import { useEffect, useState } from 'react';
import { z } from 'zod';

import { adminAPI } from '@/lib/api/admin';
import { safeJson } from '@/lib/api/typed-json';
import { createResourceStore, useResource } from '@/lib/state/create-resource-store';
import type { ResourceStatus } from '@/lib/state/status';

const OAuthGrantSchema = z.object({
  id: z.string(),
  client_name: z.string(),
  scopes: z.array(z.string()),
  created_at: z.string(),
  last_used_at: z.string().nullable(),
});
export type OAuthGrant = z.infer<typeof OAuthGrantSchema>;

export interface OAuthGrantsHook {
  status: ResourceStatus;
  grants: readonly OAuthGrant[];
  revoke: (id: string) => Promise<void>;
}

const grantsStore = createResourceStore<OAuthGrant[]>({
  name: 'oauth-grants',
  fetcher: () => adminAPI.get('/oauth/grants', z.array(OAuthGrantSchema)),
});

// Throws → the caller reports it (useAction); the row stays.
async function revoke(id: string): Promise<void> {
  await adminAPI.deleteVoid(`/oauth/grants/${id}`);
  grantsStore.getState().mutate((prev) => (prev ?? []).filter((g) => g.id !== id));
}

const ResourceSchema = z.object({ resource: z.string() });

// fetchConnectAddress —— the address an app is given, read from the backend's own discovery
// document (the same one the app reads). One source: it derives from the owner's public URL, not
// from the origin this admin page happens to be open on.
async function fetchConnectAddress(): Promise<string> {
  const res = await fetch('/.well-known/oauth-protected-resource');
  if (!res.ok) throw new Error(`resource metadata: ${res.status}`);
  return (await safeJson(res, ResourceSchema)).resource;
}

// useConnectAddress —— '' while loading and on failure: the page shows no address rather than a
// guessed one.
export function useConnectAddress(): string {
  const [address, setAddress] = useState('');
  useEffect(() => { void fetchConnectAddress().then(setAddress, () => setAddress('')); }, []);
  return address;
}

export function useOAuthGrants(): OAuthGrantsHook {
  const r = useResource(grantsStore);
  const ensureLoaded = r.ensureLoaded;
  useEffect(() => { void ensureLoaded(); }, [ensureLoaded]);
  return { status: r.status, grants: r.data ?? [], revoke };
}
