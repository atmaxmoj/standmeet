// AssetsSection —— /admin/assets. The global asset pool: every image / file the owner
// has uploaded, owner-owned and shared across corpus entries and microsites.
//
// Delete is guarded server-side: an asset still cited by a corpus entry or a microsite
// refuses to delete (409, no code). The delete's error toast then reads who references it and
// says "used by N notes and M pages, remove it from those first" in the page's language
// (useAssetDeleteFailure) — the owner removes it from the referrers first, then the asset. Uploading into the pool + citing an asset happen elsewhere (corpus slash command,
// microsite asset widget); this section is the pool's viewer + the guarded delete.

'use client';

import { useTranslations } from 'next-intl';

import { FilePicker } from '@/components/admin/atoms/FilePicker';
import { SectionHeader } from '@/components/admin/SectionHeader';
import { FaviconEditor } from '@/components/admin/sections/page/FaviconEditor';
import { ListSkeleton } from '@/components/skeletons/ListSkeleton';
import { LoadMore } from '@/components/admin/LoadMore';
import { LoadRegion } from '@/components/admin/ListPane';
import { isImage, sizeLabel, useAssetDeleteFailure, useAssetRefCount, useAssets, type PoolAsset } from '@/lib/admin/use-assets';
import { useAssetsTrash } from '@/lib/admin/use-trash';
import { totalLabel } from '@/lib/state/create-paged-store';
import { DANGER_ACTION_CLASS, usePendingRun } from '@/lib/ui/danger-action';
import { useFocusAfterRemove } from '@/lib/ui/focus-after-remove';
import { useToast } from '@/lib/ui/toast';
import { useActionState } from '@/lib/ui/use-action';
import { useReportError } from '@/lib/ui/use-report-error';

export function AssetsSection() {
  const t = useTranslations('adminPages.assets');
  const hook = useAssets();
  return (
    <>
      <SectionHeader
        kicker={t('kicker')}
        slug="assets"
        count={totalLabel(hook.page.total, (n) => t('count', { n }))}
      />
      <Intro />
      <FaviconBlock />
      <UploadBar hook={hook} />
      <Body hook={hook} />
    </>
  );
}

// FaviconBlock —— the site favicon is chosen FROM an image in this pool, so its control lives here in
// Resources → Assets, where the owner looks for it (owner: "favicon 在这个资源下面"). It was buried in
// Account, unreachable by the Resources nav.
function FaviconBlock() {
  return (
    <div className="border-y border-(--color-rule) py-4 mb-6">
      <FaviconEditor />
    </div>
  );
}

// UploadBar —— the pool's own "add" entry: pick a file → it uploads straight into the pool (no
// corpus entry needed) and the list re-fetches, so the new card is the receipt.
function UploadBar({ hook }: { hook: Hook }) {
  const t = useTranslations('adminPages.assets');
  // busy —— the upload is in flight: the picker reads "uploading…" until the list has re-fetched.
  const [run, busy] = useActionState();
  const onPick = (files: FileList | null) => {
    const file = files?.[0];
    file && void run(() => hook.upload(file).then(hook.reload), { success: t('uploaded') });
  };
  return (
    // justify-items-start: this div is a subgrid row (.sm-admin-grid > div), whose items stretch
    // across all ten tracks; the outlined picker shrinks to its label.
    <div className="mb-6 justify-items-start">
      <FilePicker
        label={t('upload')}
        kind="outline"
        testid="assets-upload"
        accept="image/*,application/pdf"
        onPick={onPick}
        busy={busy}
        busyLabel={t('uploading')}
      />
    </div>
  );
}

function Intro() {
  const t = useTranslations('adminPages.assets');
  return (
    <p className="block font-serif text-body text-(--color-muted) mb-6 lg:col-span-7">
      {t('intro')}
    </p>
  );
}

type Hook = ReturnType<typeof useAssets>;

function Body({ hook }: { hook: Hook }) {
  // One LoadRegion at one position for loading and error: the failure is announced in place.
  const map = {
    loading: <LoadRegion><ListSkeleton count={4} /></LoadRegion>,
    error: <LoadRegion><ErrorBlock /></LoadRegion>,
    empty: <EmptyState />,
    list: <AssetGrid hook={hook} />,
  } as const;
  return map[pickState(hook)];
}

// NOT_READY maps a non-ready status to a body state; 'ready' is handled separately (by count).
const NOT_READY = { idle: 'loading', loading: 'loading', error: 'error' } as const;

function pickState(hook: Hook): 'loading' | 'error' | 'empty' | 'list' {
  return hook.status === 'ready'
    ? (hook.assets.length === 0 ? 'empty' : 'list')
    : NOT_READY[hook.status];
}

function ErrorBlock() {
  const t = useTranslations('adminPages.assets');
  return (
    <p className="mono text-meta text-(--color-accent) mt-8" data-testid="assets-error">
      {t('error')}
    </p>
  );
}

function EmptyState() {
  const t = useTranslations('adminPages.assets');
  return (
    <p className="font-serif text-body italic text-(--color-muted) mt-8" data-testid="assets-empty">
      {t('empty')}
    </p>
  );
}

function AssetGrid({ hook }: { hook: Hook }) {
  return (
    <>
      <div
        data-testid="assets-list"
        // The page's own tracks: a card is 2 columns wide from 1024 (five across columns 3–12),
        // 4 of 12 below that, 3 of 6 on a phone.
        className="grid grid-cols-subgrid gap-y-6"
      >
        {hook.assets.map((a) => <AssetCard key={a.asset_id} asset={a} hook={hook} />)}
      </div>
      <LoadMore page={hook.page} testid="assets-load-more" />
    </>
  );
}

function AssetCard({ asset, hook }: { asset: PoolAsset; hook: Hook }) {
  return (
    <div
      data-row="asset" data-testid={`asset-card-${asset.asset_id}`}
      className="col-span-3 sm:col-span-4 lg:col-span-2 flex flex-col min-w-0"
    >
      <AssetPreview asset={asset} />
      <div className="flex items-baseline justify-between gap-2 py-2 border-b border-(--color-rule)">
        <span className="min-w-0 mono text-meta text-(--color-muted) truncate">
          {asset.original_filename} · {sizeLabel(asset.size_bytes)}
        </span>
        <DeleteButton asset={asset} hook={hook} />
      </div>
      <AssetUse id={asset.asset_id} />
    </div>
  );
}

// AssetUse —— what the card's file is used by, read from its references (delete stays on every card:
// the backend refuses a file in use).
function AssetUse({ id }: { id: string }) {
  const t = useTranslations('adminPages.assets');
  const n = useAssetRefCount(id);
  return n === null ? null : (
    <span className="mono text-meta text-(--color-faint) pt-1">{n === 0 ? t('unused') : t('usedBy', { n })}</span>
  );
}

function AssetPreview({ asset }: { asset: PoolAsset }) {
  // Asset urls are dynamic MinIO-served blobs, not build-time imports, so next/image's static
  // optimizer can't handle them — a plain <img> is correct here.
  return isImage(asset) ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={asset.url}
      alt={asset.original_filename}
      className="w-full h-28 object-cover bg-(--color-surface)"
    />
  ) : (
    <div className="w-full h-28 flex items-center justify-center bg-(--color-surface) mono text-meta tracking-[0.14em] uppercase text-(--color-faint)">
      {asset.content_type || 'file'}
    </div>
  );
}

// A pool delete goes to the trash for 90 days, so it does not ask first: the toast says so and
// offers the restore right there (the Trash section keeps the same restore for later).
function useAssetUndo(hook: Hook): (id: string) => void {
  const t = useTranslations('adminPages.assets');
  const tr = useTranslations('adminCorpus.trash');
  const toast = useToast();
  const trash = useAssetsTrash();
  const report = useReportError();
  return (id) => toast.success(t('deleted'), {
    label: tr('restore'),
    onClick: () => { void trash.restore(id).then(hook.reload, report); },
  });
}

function DeleteButton({ asset, hook }: { asset: PoolAsset; hook: Hook }) {
  const t = useTranslations('adminPages.assets');
  const undo = useAssetUndo(hook);
  // A file still in use says how many notes and pages use it (not the backend's English).
  const failed = useAssetDeleteFailure();
  // A second press while it runs is ignored; aria-busy + sm-pending show it is running.
  const pending = usePendingRun();
  // The card leaves on success: focus goes to the next card's delete, never <body>.
  const away = useFocusAfterRemove();
  const onClick = () => pending.run(() => {
    away.arm();
    return hook.remove(asset.asset_id).then(hook.reload).then(
      () => undo(asset.asset_id), (e: unknown) => failed(asset.asset_id, e),
    );
  });
  return (
    <button
      type="button" ref={away.ref} data-remove=""
      data-testid={`asset-delete-${asset.asset_id}`}
      aria-label={`${t('delete')}: ${asset.original_filename}`} aria-busy={pending.busy}
      className={`sm-hit sm-pending ${DANGER_ACTION_CLASS} shrink-0`}
      onClick={onClick}
    >
      {t('delete')}
    </button>
  );
}
