// WikiSection —— /admin/wiki, named "notes" in the sidebar. What your AI answers from.
//
// Each row says what the note says and who can read it (people with a code · everyone) (wiki/WikiNoteRow).
// The tier row on top counts the notes in each tier and filters to one. Writing or editing a note ends on a receipt that offers "ask as a
// visitor", so the owner can check that the AI uses it.

'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useState, type Ref } from 'react';

import { LoadRegion } from '@/components/admin/ListPane';
import { useReturnFocus } from '@/components/admin/atoms/ConfirmDelete';
import { HEADER_ACTION_CLS, SectionHeader } from '@/components/admin/SectionHeader';
import { Chip } from '@/components/admin/atoms/Chip';
import { CorpusEntryForm } from '@/components/admin/sections/corpus/CorpusEntryForm';
import { TierChoice } from '@/components/admin/sections/corpus/SEOEditor';
import {
  LABEL, SavedReceipt, WikiCard, tierOf, type Tier,
} from '@/components/admin/sections/wiki/WikiNoteRow';
import { CorpusViewToggle } from '@/components/admin/atoms/CorpusViewToggle';
import { CorpusTreeGrid } from '@/components/admin/sections/corpus/CorpusTreeGrid';
import { CorpusSearchRow } from '@/components/admin/sections/corpus/CorpusSearchRow';
import { TagFilterRow } from '@/components/admin/sections/corpus/TagFilterRow';
import { corpusListing } from '@/lib/admin/corpus-listing';
import { useCorpusSearch } from '@/lib/admin/use-corpus-search';
import { useCorpusGrowth } from '@/lib/admin/use-corpus-growth';
import { useGenreTags } from '@/lib/admin/use-genre-tags';
import { useCorpusView } from '@/lib/admin/corpus-view';
import { ListSkeleton } from '@/components/skeletons/ListSkeleton';
import {
  useCorpusActions,
  type CorpusActionsHook,
  type CorpusEntryInput,
} from '@/lib/admin/use-corpus-actions';
import {
  activeTagOf, pickWikiBodyState, useWiki, loadWikiTreeChildren,
  type WikiHook, type WikiSummary,
} from '@/lib/admin/use-wiki';
import { runWith } from '@/lib/admin/use-corpus-form';
import { totalLabel } from '@/lib/state/create-paged-store';
import { useEffectErrorToast, useToast } from '@/lib/ui/toast';

export function WikiSection() {
  const hook = useWiki();
  const actions = useCorpusActions();
  useEffectErrorToast(actions.error);
  return (
    <>
      <Header actions={actions} />
      <WikiBody hook={hook} actions={actions} />
    </>
  );
}

// wikiCount —— the genre's real COUNT(*) (growth), the same number the sidebar reads; never the
// loaded page. Null until growth arrives.
function wikiCount(growth: ReturnType<typeof useCorpusGrowth>['growth']): number | null {
  return growth?.by_tier.wiki ?? null;
}

function Header({ actions }: { actions: CorpusActionsHook }) {
  const tk = useTranslations('adminCorpus.kicker');
  const tc = useTranslations('adminCorpus.count');
  const tn = useTranslations('adminCorpus.notes');
  const [creating, setCreating] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const { growth } = useCorpusGrowth();
  const onSaved = (title: string) => { setCreating(false); setSaved(title); };
  // The form closing (save or cancel) unmounts the focused control: focus returns to the remounted
  // NEW button.
  const newRef = useReturnFocus(creating);
  return (
    <>
      <SectionHeader
        kicker={tk('wiki')}
        slug="wiki"
        subtitle={tn('subtitle')}
        count={totalLabel(wikiCount(growth), (n) => tc('entries', { n }))}
        // While the form is open the button goes away (a grey button there read as "broken").
        action={creating ? null : <NewBtn btnRef={newRef} onClick={() => { setCreating(true); setSaved(null); }} />}
      />
      <CreateSlot open={creating} actions={actions} onSaved={onSaved} onCancel={() => setCreating(false)} />
      <SavedReceipt title={saved} onClose={() => setSaved(null)} />
    </>
  );
}

function CreateSlot({ open, actions, onSaved, onCancel }: {
  open: boolean; actions: CorpusActionsHook; onSaved: (title: string) => void; onCancel: () => void;
}) {
  return open ? (
    <div className="mb-6 pb-6 border-b border-(--color-rule)">
      <CreateForm actions={actions} onSaved={onSaved} onCancel={onCancel} />
    </div>
  ) : null;
}

function NewBtn({ onClick, btnRef }: { onClick: () => void; btnRef: Ref<HTMLButtonElement> }) {
  const t = useTranslations('adminCorpus.wiki');
  return (
    <button
      type="button" onClick={onClick} ref={btnRef}
      data-testid="wiki-new-btn"
      className={HEADER_ACTION_CLS}
    >
      {t('newEntry')}
    </button>
  );
}

function CreateForm({ actions, onSaved, onCancel }: {
  actions: CorpusActionsHook; onSaved: (title: string) => void; onCancel: () => void;
}) {
  const toast = useToast();
  const ta = useTranslations('adminCorpus.action');
  const tt = useTranslations('adminCorpus.toast');
  const [tier, setTier] = useState<Tier>('codes');
  const onSubmit = (input: CorpusEntryInput) => void runWith(
    () => actions.createWiki(input, tier === 'all'),
    () => { toast.success(tt('wikiCreated')); onSaved(input.title); },
  );
  return (
    <div className="flex flex-col gap-6">
      {/* The tiers' heading is TierChoice's own <legend>. */}
      <TierChoice name="wiki-create" tier={tier} setTier={setTier} />
      <CorpusEntryForm
        busy={actions.pending} failure={actions.failure}
        submitLabel={ta('createNote')}
        testidPrefix="wiki-create"
        parentList="/corpus/wiki"
        onSubmit={onSubmit}
        onCancel={onCancel}
      />
    </div>
  );
}

function WikiBody({ hook, actions }: { hook: WikiHook; actions: CorpusActionsHook }) {
  const map = {
    // One LoadRegion at this position for both: the live region is mounted from the first load.
    loading: <LoadRegion><LoadingBlock /></LoadRegion>,
    error: <LoadRegion><ErrorBlock message={hook.error ?? ''} /></LoadRegion>,
    empty: <EmptyState />,
    list: <ReadyBody page={hook} actions={actions} />,
  } as const;
  return map[pickWikiBodyState(hook)];
}

function LoadingBlock() {
  const t = useTranslations('adminCorpus.notes');
  return (
    <div className="flex flex-col gap-2">
      <p className="mono text-meta text-(--color-faint)">{t('loading')}</p>
      <ListSkeleton count={3} />
    </div>
  );
}

function tierCounts(rows: readonly WikiSummary[]): Record<Tier, number> {
  const out: Record<Tier, number> = { codes: 0, all: 0 };
  rows.forEach((r) => { out[tierOf(r)] += 1; });
  return out;
}

function inTier(rows: readonly WikiSummary[], tier: Tier | null): WikiSummary[] {
  return rows.filter((r) => tier === null || tierOf(r) === tier);
}

const TIER_ORDER: readonly Tier[] = ['all', 'codes'];

// listTotal —— how many notes match the list's query: the server's total, else the loaded rows
// once nothing is left to load, else unknown.
function listTotal(page: WikiHook): number | null {
  return page.total ?? (page.hasMore ? null : page.items.length);
}

// TierFilter —— a filter to one tier, with real counts only. A count is shown only when every
// matching note is loaded: counting a partial page would print a number that is not true.
function TierFilter({ rows, total, tier, setTier }: {
  rows: readonly WikiSummary[]; total: number | null; tier: Tier | null; setTier: (t: Tier | null) => void;
}) {
  const t = useTranslations('adminCorpus.notes');
  const tr = useTranslations('adminCorpus.reach');
  const counts = tierCounts(rows);
  const label = rows.length === total
    ? (x: Tier) => t('tierCount', { tier: tr(x), n: counts[x] })
    : (x: Tier) => tr(x);
  const allLabel = total === null ? t('allPlain') : t('all', { n: total });
  return (
    <div className="flex flex-col gap-2" data-testid="wiki-tier-filter">
      <span className={LABEL}>{tr('heading')}</span>
      <div className="sm-corpus-run">
        <Chip active={tier === null} onClick={() => setTier(null)}>{allLabel}</Chip>
        {TIER_ORDER.map((x) => (
          <Chip key={x} active={tier === x} onClick={() => setTier(tier === x ? null : x)}>
            {label(x)}
          </Chip>
        ))}
      </div>
    </div>
  );
}

function ReadyBody({ page, actions }: { page: WikiHook; actions: CorpusActionsHook }) {
  const [view, setView] = useCorpusView('wiki');
  const [tier, setTier] = useState<Tier | null>(null);
  const tags = useGenreTags('wiki');
  const activeTag = activeTagOf(page);
  const { setParams } = page;
  // Picking a tag or a tier is a flat query, and its answer is the card wall (the tree is lazy and
  // cannot be filtered without lying), so either switches to grid.
  const pickTag = useCallback((t: string | null) => {
    setParams({ tag: t ?? '' });
    t === null || setView('grid');
  }, [setParams, setView]);
  const pickTier = (t: Tier | null) => { setTier(t); t === null || setView('grid'); };
  const search = useCorpusSearch('wiki');
  const listing = corpusListing({ search, searchRows: search.rows, page, view });
  return (
    <>
      {/* sm-notes-tools: folded away on a phone while a note is open (grid-corpus.css). */}
      <div className="sm-notes-tools">
      <CorpusSearchRow hook={search} />
      <div className="flex flex-col gap-4 mb-6">
        <TierFilter rows={page.items} total={listTotal(page)} tier={tier} setTier={pickTier} />
        <div className="flex items-baseline justify-between gap-4 flex-wrap">
          <TagFilterRow {...tags} activeTag={activeTag} setActiveTag={pickTag} />
          <CorpusViewToggle view={listing.view} onChange={setView} />
        </div>
      </div>
      </div>
      <CorpusTreeGrid
        view={listing.view} rows={inTier(listing.rows, tier)} more={listing.more} testid="wiki-list"
        treeHeads={<ColumnHeads />}
        rowTestid={(r) => `wiki-row-${r.id}`}
        loadChildren={loadWikiTreeChildren}
        renderCard={(row, { hasChildren }) => (
          <WikiCard entry={row} actions={actions} childCount={row.descendants} hasChildren={hasChildren} />
        )}
      />
      <Footnote />
    </>
  );
}

// ColumnHeads —— the three questions, named once above the rows in the tree (the card wall and a
// phone name them on each row). Inside the tree's root and in a tree row, as the cards are: the
// same reserved toggle space gives heads and depth-0 cards one width, the right-hand cells share
// one right edge at every depth, and heads and rows stack together on the root's one width.
function ColumnHeads() {
  const t = useTranslations('adminCorpus.notes');
  const tr = useTranslations('adminCorpus.reach');
  return (
    <div className="sm-corpus-tree-row" aria-hidden="true">
      <div className="sm-note-card">
        <div className="sm-note-row sm-note-heads pb-2">
          <span className={`sm-note-main ${LABEL}`}>{t('colNote')}</span>
          <span className={`sm-note-reach ${LABEL}`}>{tr('heading')}</span>
        </div>
      </div>
    </div>
  );
}

function Footnote() {
  const t = useTranslations('adminCorpus.notes');
  return <p className="font-serif text-small text-(--color-muted) sm-measure pt-6">{t('footnote')}</p>;
}

function ErrorBlock({ message }: { message: string }) {
  const t = useTranslations('adminCorpus.notes');
  return (
    <div className="flex flex-col gap-2 py-6 border-t border-(--color-rule)" data-testid="wiki-error">
      <p className="font-serif text-lead text-(--color-accent)">{t('errorTitle')}</p>
      <p className="font-serif text-body text-(--color-muted) sm-measure">{t('errorBody')}</p>
      <p className="mono text-meta text-(--color-faint)">{message}</p>
    </div>
  );
}

function EmptyState() {
  const t = useTranslations('adminCorpus.wiki');
  const tn = useTranslations('adminCorpus.notes');
  return (
    <div className="flex flex-col gap-2 py-6 border-t border-dashed border-(--color-rule)">
      <p className="font-serif text-lead text-(--color-ink)">{tn('emptyTitle')}</p>
      <p className="block font-serif text-body text-(--color-muted) sm-measure">
        {t.rich('empty', { tool: (c) => <span className="mono">{c}</span> })}
      </p>
    </div>
  );
}
