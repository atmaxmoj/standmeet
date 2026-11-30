// TrashSection —— /admin/trash. Every delete of an owner asset lands here for 90 days (the server
// purges it after): corpus entries (restored with the descendants deleted with them and their
// links), résumé masters, microsites (restored with their builds and store) and asset pool files
// (restored with their blob).

'use client';

import { useTranslations } from 'next-intl';
import { useEffect } from 'react';

import { HoldSkeleton, ListPane, useFirstLoad } from '@/components/admin/ListPane';
import { SectionHeader } from '@/components/admin/SectionHeader';
import styles from '@/components/admin/sections/TrashSection.module.css';
import {
  useAssetsTrash, useMastersTrash, useMicrositesTrash, useTrash, type TrashItem,
} from '@/lib/admin/use-trash';
import { useErrorText } from '@/lib/ui/error-text';
import { useFocusAfterRemove } from '@/lib/ui/focus-after-remove';
import { useEffectErrorToast, useToast } from '@/lib/ui/toast';
import { usePending } from '@/lib/ui/use-pending';
import { useStamp } from '@/lib/ui/use-stamp';

// kindName —— each corpus genre by the name the sidebar gives it; an unknown genre shows as is.
const KINDS = new Set(['wiki', 'raw', 'output', 'subjectivity', 'writing', 'post']);

function kindName(ts: ReturnType<typeof useTranslations>, genre: string): string {
  return KINDS.has(genre) ? ts(`kind.${genre}`) : genre;
}

export function TrashSection() {
  const t = useTranslations('adminCorpus.trash');
  const tp = useTranslations('adminCorpus.posts');
  const ts = useTranslations('adminCorpus.states');
  const hook = useTrash();
  const masters = useMastersTrash();
  const sites = useMicrositesTrash();
  const files = useAssetsTrash();
  const all = [hook, masters, sites, files];
  const { refresh } = hook;
  const refreshMasters = masters.refresh;
  const refreshSites = sites.refresh;
  const refreshFiles = files.refresh;
  // Always re-read on entry: deletes happen in other sections (and over MCP).
  useEffect(() => {
    void refresh(); void refreshMasters(); void refreshSites(); void refreshFiles();
  }, [refresh, refreshMasters, refreshSites, refreshFiles]);
  useEffectErrorToast(firstError(all));
  const count = all.reduce((n, g) => n + g.items.length, 0);
  const firstLoad = useFirstLoad(all.map((g) => g.status));
  // Posts come back from the corpus trash like any genre, but have no title or tree: they read as
  // their own group, each named by its text.
  const notes = hook.items.filter((i) => i.genre !== 'post');
  const posts = hook.items.filter((i) => i.genre === 'post').map((i) => ({ ...i, name: i.title }));
  return (
    <>
      <SectionHeader kicker={t('kicker')} slug="trash" />
      <p className={styles.intro}>{t('intro')}</p>
      {/* Empty only when every trash is: "the trash is empty" over a trashed page would lie.
          Until all four trashes answered once, the skeleton holds the place: a group that lands
          first would otherwise be pushed down by the notes landing above it. */}
      <ListPane
        status={firstLoad ? 'loading' : hook.status} count={firstLoad ? 0 : count}
        skeleton={<HoldSkeleton />}
        empty={<p className="font-serif text-body text-(--color-muted)" data-testid="trash-empty">{t('empty')}</p>}
      >
        <div className={styles.list}>
          {notes.map((item) => <TrashRow key={item.id} item={item} restore={hook.restore} />)}
        </div>
        <NamedGroup kind="post" label={tp('trashGroup')} items={posts} restore={hook.restore} />
        <NamedGroup kind="master" label={t('masters')} items={masters.items} restore={masters.restore} />
        <NamedGroup
          kind="microsite" label={t('microsites')} restore={sites.restore}
          items={sites.items.map((p) => ({ ...p, name: `/p/${p.slug}` }))}
        />
        <NamedGroup kind="asset" label={t('assets')} items={files.items} restore={files.restore} />
      </ListPane>
      <p className="font-serif text-small text-(--color-muted) sm-measure pt-6">{ts('obsidianNote')}</p>
    </>
  );
}

// firstError —— the first trash that failed to load, if any.
function firstError(groups: readonly { error: string | null }[]): string | null {
  return groups.find((g) => g.error !== null)?.error ?? null;
}

// useRestore —— runs a restore and says how it went. It returns the promise, so the button's
// usePending keeps it aria-busy until the restore lands and ignores a repeat press.
function useRestore(title: string, restore: () => Promise<void>): () => Promise<unknown> {
  const t = useTranslations('adminCorpus.trash');
  const toast = useToast();
  const errText = useErrorText();
  return () => restore().then(
    () => toast.success(t('restored', { title })),
    (e: unknown) => toast.error(errText(e)),
  );
}

function TrashRow({ item, restore }: { item: TrashItem; restore: (id: string) => Promise<void> }) {
  const t = useTranslations('adminCorpus.trash');
  const ts = useTranslations('adminCorpus.states');
  const onRestore = useRestore(item.title, () => restore(item.id));
  const pending = usePending();
  // The row leaves on success: focus goes to the next row's restore, never <body>.
  const away = useFocusAfterRemove();
  return (
    <div className={styles.row} data-row="trash-note" data-testid={`trash-row-${item.id}`}>
      <span className={`${styles.meta} ${styles.kind}`}>{kindName(ts, item.genre)}</span>
      <span className={styles.title}>{item.title}</span>
      {item.descendants > 0 && (
        <span className={`${styles.meta} ${styles.kids}`}>{t('withChildren', { n: item.descendants })}</span>
      )}
      <Dates deletedAt={item.deleted_at} purgeAt={item.purge_at} />
      <button
        type="button" className={`sm-pending sm-btn sm-btn-sm sm-btn-outline ${styles.restore}`}
        {...pending.props(() => { away.arm(); return onRestore(); })} ref={away.ref} data-remove=""
        data-testid={`trash-restore-${item.id}`} aria-label={`${t('restore')}: ${item.title}`}
      >
        {t('restore')}
      </button>
    </div>
  );
}

// NamedTrash —— a trashed thing that is just a name: a résumé master, a microsite.
interface NamedTrash { id: string; name: string; deleted_at: string; purge_at: string }

function NamedGroup({ kind, label, items, restore }: {
  kind: string; label: string; items: readonly NamedTrash[]; restore: (id: string) => Promise<void>;
}) {
  return items.length > 0 && (
    <section className={styles.group} data-testid={`trash-${kind}s`}>
      <div className="sm-smallcaps">{label}</div>
      <div className={styles.list}>
        {items.map((it) => <NamedRow key={it.id} kind={kind} item={it} restore={restore} />)}
      </div>
    </section>
  );
}

function NamedRow({ kind, item, restore }: {
  kind: string; item: NamedTrash; restore: (id: string) => Promise<void>;
}) {
  const t = useTranslations('adminCorpus.trash');
  const onRestore = useRestore(item.name, () => restore(item.id));
  const pending = usePending();
  // The row leaves on success: focus goes to the next row's restore, never <body>.
  const away = useFocusAfterRemove();
  return (
    <div className={styles.row} data-row={`trash-${kind}`} data-testid={`trash-${kind}-row-${item.id}`}>
      <span className={`${styles.title} ${styles.titleWide}`}>{item.name}</span>
      <Dates deletedAt={item.deleted_at} purgeAt={item.purge_at} />
      <button
        type="button" className={`sm-pending sm-btn sm-btn-sm sm-btn-outline ${styles.restore}`}
        {...pending.props(() => { away.arm(); return onRestore(); })} ref={away.ref} data-remove=""
        data-testid={`trash-${kind}-restore-${item.id}`} aria-label={`${t('restore')}: ${item.name}`}
      >
        {t('restore')}
      </button>
    </div>
  );
}

function Dates({ deletedAt, purgeAt }: { deletedAt: string; purgeAt: string }) {
  const t = useTranslations('adminCorpus.trash');
  const { day } = useStamp();
  return (
    <>
      <span className={`${styles.meta} ${styles.deleted}`}>{t('deletedOn', { date: day(deletedAt) })}</span>
      <span className={`${styles.meta} ${styles.purge}`}>{t('purgeOn', { date: day(purgeAt) })}</span>
    </>
  );
}
