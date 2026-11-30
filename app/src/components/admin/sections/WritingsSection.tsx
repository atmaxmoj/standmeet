// WritingsSection —— /admin/writings. The owner hand-writes markdown writings + edits +
// deletes + publish/unpublish + cover image. MCP handoff goes through the same backend, so
// this is the web fallback path for when the owner isn't running Claude Desktop.

'use client';

import { useTranslations } from 'next-intl';
import { createContext, useCallback, useContext, useState } from 'react';

import { Btn } from '@/components/admin/atoms/Btn';
import { CorpusViewToggle } from '@/components/admin/atoms/CorpusViewToggle';
import { CorpusTreeGrid } from '@/components/admin/sections/corpus/CorpusTreeGrid';
import { useCorpusView } from '@/lib/admin/corpus-view';
import { pickExcerpt } from '@/lib/admin/corpus-tree';
import {
  useDeferredDelete, useHiddenWritings, type HiddenWritings,
} from '@/components/admin/sections/writings/deferred-delete';
import { EditorSideRail } from '@/components/admin/sections/writings/EditorSideRail';
import { EssayFacts, tierOf } from '@/components/admin/sections/writings/EssayFacts';
import { SectionHeader } from '@/components/admin/SectionHeader';
import { Toggle } from '@/components/atoms/Toggle';
import { ListPane } from '@/components/admin/ListPane';
import { ObsidianBar } from '@/components/admin/sections/writings/ObsidianBar';
import {
  WritingForm, EMPTY_VALUES,
  type WritingFormValues, type WritingFormSubmit,
} from '@/components/admin/sections/writings/WritingForm';
import {
  useWritings, loadWritingTreeChildren,
  type WritingsHook, type WritingCounts, type AdminWritingView,
  type WritingSaveBundle, type WritingSaveData,
} from '@/lib/admin/use-writings';
import { useAction } from '@/lib/ui/use-action';
import { useFocusAfterRemove } from '@/lib/ui/focus-after-remove';
import { usePending } from '@/lib/ui/use-pending';
import { useEffectErrorToast } from '@/lib/ui/toast';

export function WritingsSection() {
  const t = useTranslations('adminCorpus.writings');
  const tk = useTranslations('adminCorpus.kicker');
  const tc = useTranslations('adminCorpus.count');
  const hook = useWritings();
  const hidden = useHiddenWritings();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<AdminWritingView | null>(null);
  useEffectErrorToast(hook.page.error);
  // One root element: the shell makes it a subgrid of the window's columns 3–12.
  return (
    <div>
      <SectionHeader
        kicker={tk('writings')}
        slug="writings"
        count={writingCountLabel(hook, tc, hidden)}
        action={<Btn kind="solid" onClick={() => setCreating(true)}>{t('newWriting')}</Btn>}
      />
      <Intro />
      <ObsidianBar onImported={() => hook.refresh()} />
      <InlineOrList hook={hook} editing={editing} setEditing={setEditing} />
      {creating && (
        <WritingCreateModal
          onClose={() => setCreating(false)} onCreate={hook.createWriting}
        />
      )}
    </div>
  );
}

// CountT —— the scoped `adminCorpus.count` translator, threaded into the count helpers so
// the "N writings · M drafts" label is a real plural (ICU per locale), not string concat.
type CountT = ReturnType<typeof useTranslations<'adminCorpus.count'>>;

// writingCountLabel —— from the server's published / draft totals, never the loaded rows. An essay
// waiting for its DELETE (deferred-delete) has already left the list, so it leaves the count too.
function writingCountLabel(hook: WritingsHook, tc: CountT, hidden: HiddenWritings): string {
  return hook.counts ? formatWritingCount(liveCounts(hook.counts, hidden), tc) : '';
}

function liveCounts(counts: WritingCounts, hidden: HiddenWritings): WritingCounts {
  const published = [...hidden.values()].filter(Boolean).length;
  return { ...counts, published: counts.published - published, drafts: counts.drafts - (hidden.size - published) };
}

function formatWritingCount(counts: WritingCounts, tc: CountT): string {
  const base = tc('writings', { n: counts.published });
  return counts.drafts === 0 ? base : `${base} · ${tc('drafts', { n: counts.drafts })}`;
}

function Intro() {
  const t = useTranslations('adminCorpus.essays');
  return (
    <p className="font-serif text-body text-(--color-muted) mb-6 lg:col-span-7">
      {t('intro')}
    </p>
  );
}

type EditFn = (w: AdminWritingView) => void;

// ReturnTo —— the writing whose editor just closed. The editor replaced the list, so its row's EDIT
// is remounted with autoFocus (the NotifySection "returned" pattern): focus goes back to the
// control that opened the editor, not to <body>.
const ReturnTo = createContext('');

function InlineOrList({ hook, editing, setEditing }: {
  hook: WritingsHook; editing: AdminWritingView | null; setEditing: (w: AdminWritingView | null) => void;
}) {
  const [returnTo, setReturnTo] = useState('');
  const close = () => { setReturnTo(editing?.id ?? ''); setEditing(null); };
  return editing
    ? <InlineEditor writing={editing} hook={hook} onClose={close} />
    : <ReturnTo.Provider value={returnTo}><WritingsListBody hook={hook} onEdit={setEditing} /></ReturnTo.Provider>;
}

function InlineEditor({ writing, hook, onClose }: {
  writing: AdminWritingView; hook: WritingsHook; onClose: () => void;
}) {
  const t = useTranslations('adminCorpus.writings');
  return (
    // Composer on six columns, side rail on four. A hairline above, no box.
    <div className="grid grid-cols-subgrid gap-y-6">
      <div className="col-span-full lg:col-span-6 border-t border-(--color-rule) pt-4 min-h-96" data-testid="inline-editor">
        <div className="flex justify-between items-baseline mb-4">
          <div className="sm-smallcaps">{t('composer', { slug: writing.slug })}</div>
          <button type="button" onClick={onClose} className="sm-hit inline-flex items-center mono text-meta tracking-[0.14em] uppercase text-(--color-muted) hover:text-(--color-ink) hover:underline underline-offset-4">
            <span className="sm-g-back">{t('backToList')}</span>
          </button>
        </div>
        <WritingEditModal
          writing={writing} onClose={onClose} onUpdate={hook.updateWriting}
        />
      </div>
      <div className="col-span-full lg:col-span-4"><EditorSideRail bodyMD="" /></div>
    </div>
  );
}

function WritingsListBody({ hook, onEdit }: { hook: WritingsHook; onEdit: EditFn }) {
  return (
    <ListPane status={hook.page.status} count={hook.page.items.length} empty={<EmptyState />}>
      <WritingList hook={hook} onEdit={onEdit} />
    </ListPane>
  );
}

function EmptyState() {
  const t = useTranslations('adminCorpus.essays');
  return (
    <p className="font-serif text-body italic text-(--color-muted) lg:col-span-7" data-testid="writing-list">
      {t('empty')}
    </p>
  );
}

function WritingList({ hook, onEdit }: { hook: WritingsHook; onEdit: EditFn }) {
  const [view, setView] = useCorpusView('writings');
  const del = useDeferredDelete(hook.deleteWriting);
  const rows = hook.page.items.filter((w) => !del.hidden.has(w.id));
  return (
    <>
      <div className="flex justify-end mb-4">
        <CorpusViewToggle view={view} onChange={setView} />
      </div>
      <CorpusTreeGrid
        view={view} rows={rows} hidden={del.hidden} more={hook.page} testid="writing-list"
        rowTestid={(w) => `writing-row-${w.slug}`}
        loadChildren={loadWritingTreeChildren}
        renderCard={(row) => <WritingCard writing={row} hook={hook} onEdit={onEdit} onDelete={del.start} />}
      />
    </>
  );
}

type DeleteFn = (id: string, published: boolean) => void;

function WritingCard({
  writing, hook, onEdit, onDelete,
}: { writing: AdminWritingView; hook: WritingsHook; onEdit: EditFn; onDelete: DeleteFn }) {
  return (
    // A hairline above, no box: the title, the excerpt and the actions all start on the card's
    // own left edge (the tree/grid that places the card belongs to the corpus group).
    // An essay has two facts of its own, side by side: is it finished, and who can read it. What a
    // reader without access gets sits right under "who can read", so the two are read together.
    <div data-row="writing" className="border-t border-(--color-rule) py-4 flex flex-col gap-3">
      <WritingCardHead writing={writing} />
      {pickExcerpt(writing.excerpt, writing.preview) && (
        <p className="font-serif text-small text-(--color-muted) line-clamp-2">
          {pickExcerpt(writing.excerpt, writing.preview)}
        </p>
      )}
      <EssayFacts writing={writing} stateControl={<OnPageSwitch writing={writing} hook={hook} />} />
      <WritingCardActions writing={writing} onEdit={onEdit} onDelete={onDelete} />
    </div>
  );
}

function WritingCardHead({ writing }: { writing: AdminWritingView }) {
  return (
    <div className="flex flex-col gap-1">
      <div id={`writing-title-${writing.id}`} className="font-serif text-lead">{writing.title}</div>
      <div className="mono text-meta text-(--color-faint)">/{writing.slug}</div>
    </div>
  );
}

function WritingCardActions({
  writing, onEdit, onDelete,
}: { writing: AdminWritingView; onEdit: EditFn; onDelete: DeleteFn }) {
  const tw = useTranslations('adminCorpus.writingForm');
  const tc = useTranslations('adminShell.confirmDelete');
  // A delete leaves the list at once and offers RESTORE in a toast (deferred-delete); no question.
  // The card leaving moves focus to the next card's delete (focus-after-remove).
  const away = useFocusAfterRemove();
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-3">
      <ActionBtn writing={writing} kind="edit" onClick={() => onEdit(writing)} />
      <Sep />
      <button
        type="button" ref={away.ref} data-remove="" data-testid={`writing-delete-${writing.slug}`}
        aria-label={tc('aria', { action: tw('actDelete'), name: writing.title })}
        onClick={() => { away.arm(); onDelete(writing.id, writing.published); }}
        className="sm-btn sm-btn-danger sm-btn-sm sm-hit"
      >
        {tw('actDelete')}
      </button>
    </div>
  );
}

// P-switch in the state cell: "on your page" is a switch, not a button whose words flip with the
// state. Its name is the label plus the essay's title; aria-checked carries on/off.
function OnPageSwitch({ writing, hook }: { writing: AdminWritingView; hook: WritingsHook }) {
  const te = useTranslations('adminCorpus.essays');
  const run = useAction();
  const togglePublish = useTogglePublish(writing, hook, run);
  return (
    <span className="inline-flex items-center gap-2">
      <span id={`writing-onpage-${writing.id}`} className="font-serif text-body text-(--color-ink)">{te('state.onPage')}</span>
      <Toggle
        on={writing.published} onToggle={togglePublish} testid={`writing-toggle-publish-${writing.slug}`}
        labelledBy={`writing-onpage-${writing.id} writing-title-${writing.id}`}
      />
    </span>
  );
}

function Sep() {
  return <span aria-hidden="true" className="text-(--color-faint)">·</span>;
}

type ActionKind = 'edit';

const TESTID_NAME: Record<ActionKind, string> = { edit: 'edit' };
// ACT_LABEL —— message key per action. The label is translated; TESTID_NAME keeps the
// stable English testid so e2e selectors don't move.
const ACT_LABEL: Record<ActionKind, string> = { edit: 'actEdit' };

function ActionBtn({
  writing, kind, onClick,
}: { writing: AdminWritingView; kind: ActionKind; onClick: () => unknown }) {
  const tw = useTranslations('adminCorpus.writingForm');
  // An onClick that returns its promise keeps the button aria-busy until it lands.
  const pending = usePending();
  const returned = useContext(ReturnTo) === writing.id;
  return (
    <button
      type="button"
      autoFocus={returned}
      {...pending.props(onClick)}
      data-testid={`writing-${TESTID_NAME[kind]}-${writing.slug}`}
      aria-label={`${tw(ACT_LABEL[kind])} ${writing.title}`}
      className="sm-pending sm-hit inline-flex items-center mono text-meta tracking-[0.14em] uppercase text-(--color-muted) hover:text-(--color-ink)"
    >
      {tw(ACT_LABEL[kind])}
    </button>
  );
}

type Run = ReturnType<typeof useAction>;

// publish/unpublish is a discrete one-click action → both success/failure are wrapped up by run
// (failure is no longer silent: the owner needs to know when it didn't take).
function useTogglePublish(writing: AdminWritingView, hook: WritingsHook, run: Run) {
  const tt = useTranslations('adminCorpus.toast');
  return useCallback(
    () => run(() => flipPublishOp(writing, hook),
      { key: `publish:${writing.id}`, success: writing.published ? tt('writingUnpublished') : tt('writingPublished') }),
    [writing, hook, run, tt],
  );
}

function flipPublishOp(writing: AdminWritingView, hook: WritingsHook): Promise<void> {
  return writing.published ? hook.unpublishWriting(writing.id) : hook.publishWriting(writing.id);
}

function WritingCreateModal({
  onClose, onCreate,
}: {
  onClose: () => void;
  onCreate: (bundle: WritingSaveBundle) => Promise<void>;
}) {
  const tw = useTranslations('adminCorpus.writingForm');
  const ta = useTranslations('adminCorpus.action');
  return (
    <WritingForm
      heading={tw('headingNew')}
      modalTestId="writing-create-modal"
      initial={EMPTY_VALUES}
      slugReadOnly={false}
      showPublishToggle
      submitLabel={ta('createEssay')}
      submitTestId="writing-create-submit"
      writingID=""
      onClose={onClose}
      onSubmit={(s) => onCreate(toBundle(s, true))}
    />
  );
}

function WritingEditModal({
  writing, onClose, onUpdate,
}: {
  writing: AdminWritingView;
  onClose: () => void;
  onUpdate: (id: string, bundle: WritingSaveBundle) => Promise<void>;
}) {
  const tw = useTranslations('adminCorpus.writingForm');
  const tcom = useTranslations('adminCorpus.common');
  const te = useTranslations('adminCorpus.essays');
  return (
    <WritingForm
      heading={tw('headingEdit', { slug: writing.slug })}
      modalTestId="writing-edit-modal"
      accessNote={te('accessNote', { tier: te(`tier.${tierOf(writing)}`) })}
      initial={writingToValues(writing)}
      slugReadOnly
      showPublishToggle={false}
      submitLabel={tcom('save')}
      submitTestId="writing-edit-submit"
      assetURLs={writing.asset_urls ?? {}}
      writingID={writing.id}
      onClose={onClose}
      onSubmit={(s) => onUpdate(writing.id, toBundle(s, false, {
        visibility: writing.visibility, locked_body: writing.locked_body,
      }))}
    />
  );
}

function writingToValues(w: AdminWritingView): WritingFormValues {
  return {
    slug: w.slug, title: w.title, excerpt: w.excerpt, bodyMD: w.body_md,
    coverHeadline: w.cover_headline,
    coverHue: w.cover_hue,
    coverAsset: coverAssetFor(w),
    tags: w.tags.join(', '),
    parentID: w.parent_id ?? '',
    publish: w.published,
  };
}

function coverAssetFor(w: AdminWritingView): { id: string; url: string } {
  const id = w.cover_image_asset_id ?? '';
  return { id, url: lookupAssetURL(id, w.asset_urls ?? {}) };
}

function lookupAssetURL(id: string, map: Record<string, string>): string {
  return map[id] ?? '';
}

// toBundle —— what WritingForm submits back (values + pending files) → converted into a
// WritingSaveBundle for createWriting/updateWriting. On create it includes slug +
// publish fields; on edit it doesn't (that goes through a separate publish endpoint, slug is in the URL).
//
// `access` is who can read the writing. The form has no control for it, so a save must hand back
// what the writing already has: a private essay edited here stays private. A new writing starts public.
type WritingAccess = Pick<WritingSaveData, 'visibility' | 'locked_body'>;
const PUBLIC_ACCESS: WritingAccess = { visibility: 'public', locked_body: '' };

function toBundle(
  s: WritingFormSubmit, isCreate: boolean, access: WritingAccess = PUBLIC_ACCESS,
): WritingSaveBundle {
  return { data: toSaveData(s.values, isCreate, access), files: s.files };
}

function toSaveData(v: WritingFormValues, isCreate: boolean, access: WritingAccess): WritingSaveData {
  const base: WritingSaveData = {
    title: v.title, excerpt: v.excerpt, body_md: v.bodyMD,
    cover_image_ref: v.coverAsset.id, cover_headline: v.coverHeadline,
    cover_hue: v.coverHue,
    visibility: access.visibility, locked_body: access.locked_body,
    parent_id: v.parentID,
    tags: parseTags(v.tags), cross_refs: [],
  };
  return isCreate ? { ...base, slug: v.slug, publish: v.publish } : base;
}

function parseTags(raw: string): string[] {
  return raw.split(',').map((t) => t.trim()).filter(Boolean);
}
