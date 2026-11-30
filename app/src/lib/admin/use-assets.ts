// use-assets —— the global asset pool for Resources → Assets.
// GET /api/admin/assets lists it; DELETE /api/admin/assets/{id} removes one — the backend
// refuses (409, with no code and an English sentence) while any corpus entry or microsite still
// uses it. The delete's error toast then asks GET /assets/{id}/references and says, in the page's
// language, how many notes and pages use the file (useAssetDeleteFailure).

import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';

import { z } from 'zod';

import { adminAPI } from '@/lib/api/admin';
import { APIError } from '@/lib/api/api-error';
import { useToast } from '@/lib/ui/toast';
import { useReportError } from '@/lib/ui/use-report-error';
import {
  createPagedStore, usePaged, type PagedState, type PagedStore,
} from '@/lib/state/create-paged-store';
import type { ResourceStatus } from '@/lib/state/status';

const PoolAssetSchema = z.object({
  asset_id: z.string(),
  kind: z.string(),
  content_type: z.string(),
  original_filename: z.string(),
  url: z.string(),
  size_bytes: z.number(),
});
export type PoolAsset = z.infer<typeof PoolAssetSchema>;

// The paged store keys rows by id; a pool asset's id is its asset_id.
const PagedAssetSchema = PoolAssetSchema.transform((a) => ({ ...a, id: a.asset_id }));

export interface AssetsHook {
  assets: readonly PoolAsset[];
  status: ResourceStatus;
  page: PagedState<PoolAsset & { id: string }>;
  query: string;
  setQuery: (q: string) => void;
  reload: () => void;
  remove: (id: string) => Promise<void>;
  upload: (file: File) => Promise<void>;
}

// useAssets —— one page of the pool at a time (docs/design/paging.md), in this component's own
// store: the Assets manager, the favicon picker (kind 'image') and the corpus attach picker each
// page and search on their own. kind filters on the server.
export function useAssets(kind: '' | 'image' = ''): AssetsHook {
  const [store] = useState<PagedStore<PoolAsset & { id: string }>>(() => createPagedStore({
    name: 'assets', path: '/assets', item: PagedAssetSchema, params: { kind, q: '' },
  }));
  const page = usePaged(store);
  const { reload: reloadPage } = page;
  const reload = useCallback(() => { void reloadPage(); }, [reloadPage]);
  const remove = useCallback((id: string) => adminAPI.deleteVoid(`/assets/${id}`), []);
  // Upload straight into the pool (no corpus entry): POST /assets, bytes as multipart. The
  // caller re-lists afterward, which is this control's receipt (the new card appears).
  const upload = useCallback((file: File) => {
    const form = new FormData();
    form.append('file', file);
    return adminAPI.postFormVoid('/assets', form);
  }, []);
  return {
    assets: page.items, status: page.status, page,
    query: page.params.q ?? '', setQuery: (q) => page.setParams({ q }),
    reload, remove, upload,
  };
}

const RefsSchema = z.array(z.object({ kind: z.string(), referrer_id: z.string() }));

// AssetUse —— who still uses a file: microsites are pages; every other referrer (a raw / wiki /
// output note, an essay, a post) is a note.
export type AssetUse = { notes: number; pages: number };

// assetInUse —— for a refused delete (409), who still uses the asset; null for any other failure.
export async function assetInUse(id: string, e: unknown): Promise<AssetUse | null> {
  if (!(e instanceof APIError) || e.status !== 409) return null;
  const refs = await adminAPI.get(`/assets/${id}/references`, RefsSchema);
  const pages = refs.filter((r) => r.kind === 'microsite').length;
  return { notes: refs.length - pages, pages };
}

// useAssetRefCount —— how many notes and pages use the file (the references read the delete guard
// also uses); null while it is unknown, so a card never says "unused" before it has asked.
export function useAssetRefCount(id: string): number | null {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    let live = true;
    adminAPI.get(`/assets/${id}/references`, RefsSchema)
      .then((refs) => { if (live) setCount(refs.length); })
      .catch(() => undefined); // unknown stays null: the card then says nothing
    return () => { live = false; };
  }, [id]);
  return count;
}

// useAssetDeleteFailure —— the delete's failure, said: "used by 2 notes and 1 page, remove it from
// those first" for a file still in use; anything else (or a references read that fails too) goes to
// the default report.
export function useAssetDeleteFailure(): (id: string, e: unknown) => Promise<void> {
  const t = useTranslations('adminShell.errors');
  const toast = useToast();
  const report = useReportError();
  return useCallback(async (id: string, e: unknown) => {
    const use = await assetInUse(id, e).catch(() => null);
    if (use === null) report(e);
    else toast.error(t('assetInUse', use));
  }, [t, toast, report]);
}

// isImage —— show a thumbnail for images; everything else (PDF etc.) shows as a named file.
export function isImage(a: PoolAsset): boolean {
  return a.kind === 'image' || a.content_type.startsWith('image/');
}

// sizeLabel —— compact human size for the card footer.
export function sizeLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
