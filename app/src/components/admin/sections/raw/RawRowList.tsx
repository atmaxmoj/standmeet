// RawRowList — Raw section list. Shows the "no raw entries yet" hint when empty.
// row actions: promote → wiki / edit / delete — all wired to backend
// PATCH/DELETE/POST endpoints.

'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState, type Ref } from 'react';

import { Chip } from '@/components/admin/atoms/Chip';
import { focusOnMount, useReturnFocus } from '@/components/admin/atoms/ConfirmDelete';
import { CorpusViewToggle } from '@/components/admin/atoms/CorpusViewToggle';
import { ListPane } from '@/components/admin/ListPane';
import { CorpusAssetsPanel } from '@/components/admin/sections/corpus/CorpusAssetsPanel';
import { CorpusTreeGrid } from '@/components/admin/sections/corpus/CorpusTreeGrid';
import { EmptyReason, useEmptyCheck } from '@/components/admin/sections/corpus/EmptyCheck';
import { HeroFields, PromoteForm } from '@/components/admin/sections/corpus/CorpusEntryForm';
import { useCorpusView } from '@/lib/admin/corpus-view';
import { loadRawTreeChildren, rawLeadDisplay } from '@/lib/admin/use-raw';
import {
  useCorpusActions,
  type CorpusActionsHook,
  type PromoteInput,
} from '@/lib/admin/use-corpus-actions';
import { heroInput, useRawHeroForm } from '@/lib/admin/use-corpus-detail';
import { appendBlock, dropAssetRef, runWith } from '@/lib/admin/use-corpus-form';
import { DANGER_ACTION_CLASS, usePendingRun, useTrashUndo } from '@/lib/ui/danger-action';
import { useFocusAfterRemove } from '@/lib/ui/focus-after-remove';
import { usePending } from '@/lib/ui/use-pending';
import { useStamp } from '@/lib/ui/use-stamp';
import { useEffectErrorToast, useToast } from '@/lib/ui/toast';

import type { RawAdminView } from '@/lib/api/admin';
import type { PagedState } from '@/lib/state/create-paged-store';

// status — this column's three outcomes must stay distinct (F-N-7). It used to be just
// `rows.length === 0 ? emptyState : list`, so when the `/admin/raw` GET failed the page said
// "no raw entries yet, push one from your MCP client" — a line the owner would act on, when
// the truth was the fetch failed.
type Props = { page: PagedState<RawAdminView> };

export function RawRowList({ page }: Props) {
  const actions = useCorpusActions();
  const [view, setView] = useCorpusView('raw');
  useEffectErrorToast(actions.error);
  return (
    <ListPane status={page.status} count={page.items.length} empty={<EmptyState />}>
      <div className="flex justify-end mb-4">
        <CorpusViewToggle view={view} onChange={setView} />
      </div>
      <CorpusTreeGrid
        view={view} rows={page.items} more={page} testid="raw-list"
        rowTestid={(r) => `raw-row-${r.id}`}
        loadChildren={loadRawTreeChildren}
        renderCard={(row, { hasChildren }) => (
          <RawRow row={row} actions={actions} hasChildren={hasChildren} turned={page.params.state === 'promoted'} />
        )}
      />
    </ListPane>
  );
}

function EmptyState() {
  const t = useTranslations('adminCorpus.raw');
  const ti = useTranslations('adminCorpus.inbox');
  return (
    <div data-testid="raw-list" className="flex flex-col gap-2 py-6 border-t border-dashed border-(--color-rule)">
      <p className="font-serif text-lead text-(--color-ink)">{ti('emptyTitle')}</p>
      <p className="font-serif text-body text-(--color-muted) sm-measure">{t('empty')}</p>
    </div>
  );
}

type RawMode = 'view' | 'edit' | 'promote';

function RawRow({
  row, actions, hasChildren = false, turned,
}: { row: RawAdminView; actions: CorpusActionsHook; hasChildren?: boolean; turned: boolean }) {
  const [mode, setMode] = useState<RawMode>('view');
  // justTurned —— turned into a note here: the row says so, and "see notes" takes focus.
  const [justTurned, setJustTurned] = useState(false);
  const onPromoted = () => { setJustTurned(true); setMode('view'); };
  // Row testid is on the CorpusTreeGrid wrapper — don't duplicate it here.
  return (
    // h-full: in the two-up wall both cards of a row end on the same rule. On a phone the actions
    // sit under the text as one line; beside it they squeezed the text and covered the date.
    <div data-row="raw" className="h-full border-b border-(--color-rule)/70 py-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:justify-between sm:gap-6">
        <div className="min-w-0 flex-1">
          <RawSourceLine source={row.source} createdAt={row.created_at} />
          <RawRowBody
            preview={row.preview} path={row.path} hasChildren={hasChildren}
            tags={row.tags} media={row.media}
          />
        </div>
        <RawRowActions row={row} actions={actions} mode={mode} setMode={setMode} turned={turned || justTurned} justTurned={justTurned} />
      </div>
      <RawInlineForms row={row} actions={actions} mode={mode} onDone={() => setMode('view')} onPromoted={onPromoted} />
    </div>
  );
}

function RawInlineForms({
  row, actions, mode, onDone, onPromoted,
}: { row: RawAdminView; actions: CorpusActionsHook; mode: RawMode; onDone: () => void; onPromoted: () => void }) {
  const map = {
    view: null,
    promote: <PromoteRow row={row} actions={actions} onDone={onDone} onPromoted={onPromoted} />,
    edit: <EditRow row={row} actions={actions} onDone={onDone} />,
  } as const;
  return map[mode];
}

// RawSourceLine —— vault origin cleaned to a breadcrumb: "obsidian:raw/a/b/c/c.md"
// → "a / b / c" (folder-note dup dropped), on one truncating line. No more long
// uppercase path crammed into an 80px column overlapping the body.
// No "has children" ▾ here: the tree's own toggle (sm-g-more, aria-expanded) says it.
function RawSourceLine({
  source, createdAt,
}: { source: string; createdAt: string }) {
  const ti = useTranslations('adminCorpus.inbox');
  const { key, values } = sourceWords(source);
  const stamp = useStamp();
  return (
    // The source takes two columns, so the date after it starts on the next column line.
    <div className="sm-corpus-tracks mono text-meta tracking-[0.1em] text-(--color-faint) mb-1 min-w-0">
      <span className="sm-corpus-w2 normal-case tracking-[0.04em] text-(--color-muted) truncate">{ti(key, values)}</span>
      <span className="shrink-0 tabular-nums normal-case tracking-[0.04em]">{stamp.day(createdAt)}</span>
    </div>
  );
}

// sourceWords —— where an item came from, said the way the owner would say it.
type SourceWords = { key: string; values: Record<string, string> };
const SOURCE_WORDS: readonly [RegExp, (s: string) => SourceWords][] = [
  [/^mcp:/i, () => ({ key: 'fromAI', values: {} })],
  [/^obsidian:/i, (s) => ({ key: 'fromObsidian', values: { path: prettySource(s) } })],
  [/^admin$/i, () => ({ key: 'fromHere', values: {} })],
];

const sourceWords = (source: string): SourceWords =>
  SOURCE_WORDS.find(([re]) => re.test(source))?.[1](source) ?? { key: 'fromOther', values: { source } };

function prettySource(source: string): string {
  const s = source.replace(/^obsidian:(raw|wiki|output)\//i, '').replace(/\.md$/i, '');
  const parts = s.split('/').filter(Boolean);
  return dropFolderNoteDup(parts).join(' / ') || source;
}

// dropFolderNoteDup —— Obsidian folder-notes serialise as "necessity/necessity.md";
// the trailing dup is noise in a breadcrumb, so collapse "a/b/b" → "a/b".
function dropFolderNoteDup(parts: readonly string[]): readonly string[] {
  const isDup = parts.length >= 2 && parts.at(-1) === parts.at(-2);
  return isDup ? parts.slice(0, -1) : parts;
}

function RawRowBody({
  preview, path, hasChildren, tags, media,
}: {
  preview?: string; path?: string | null; hasChildren?: boolean; tags: readonly string[];
  media?: RawAdminView['media'];
}) {
  // No "flagged private" badge: everything in the inbox is already only-you, so the flag tells the
  // owner nothing (the wireframe drops it).
  // The card shows the backend's clean rendered lead (LeadLine) — or nothing. It must NEVER fall
  // back to the raw body: that fallback is what leaked `$$`/```` ``` ````/`[[…]]`/`**…**` into the
  // triage list (F-R-1). An all-structure note (LeadLine "") gets an empty lead, not source markup.
  return (
    <div className="min-w-0">
      <PreviewLine preview={preview} path={path} hasChildren={hasChildren} />
      {media && (
        <div className="mono text-meta tracking-[0.06em] text-(--color-faint) mt-1">
          {media.kind} · {media.label}
        </div>
      )}
      <div className="mt-3 sm-corpus-run">
        {tags.map((t) => <Chip key={t}>{t}</Chip>)}
      </div>
    </div>
  );
}

// PreviewLine — the clean rendered lead, or a fallback. Raw has no title field; it's identified by
// its source breadcrumb + this lead. Two empty-lead cases differ:
//   · a FOLDER node (the vault import's container for a directory) has an empty body but a path like
//     "software" — show that folder name, not "(untitled)" (the owner asked "why is this untitled").
//   · a genuinely empty note (no lead, no children) still falls back to a muted "(untitled)".
// Never falls back to the raw body (that leaks markup, F-R-1).
function PreviewLine({ preview, path, hasChildren }: {
  preview?: string; path?: string | null; hasChildren?: boolean;
}) {
  const t = useTranslations('adminCorpus.raw');
  const d = rawLeadDisplay(preview, path, hasChildren);
  return d.text !== ''
    ? <p data-testid={d.testid} className="font-serif text-(--color-ink) text-body line-clamp-3">{d.text}</p>
    : <p data-testid="raw-untitled" className="font-serif italic text-(--color-faint) text-body">{t('untitled')}</p>;
}


interface RowActionsProps {
  row: RawAdminView;
  actions: CorpusActionsHook;
  mode: RawMode;
  setMode: (m: RawMode) => void;
  // turned —— the item was already turned into a note. Known only when the list is filtered to
  // "turned into notes": an inbox row does not say so itself.
  turned: boolean;
  // justTurned —— turned by this owner just now: "see notes" takes focus as it appears.
  justTurned: boolean;
}

// rowName —— the words that tell one inbox row from the next, for a row action's accessible name
// ("edit: <the row's first words>"). An inbox item has no title.
function rowName(row: RawAdminView): string {
  return (row.preview || row.path || row.id).slice(0, 60);
}

// PromoteOrDone —— an item not sorted yet offers "turn it into a note"; one already turned says so
// and points at notes, instead of offering the same action twice.
function PromoteOrDone(props: RowActionsProps & { label: string; triggerRef: Ref<HTMLButtonElement> }) {
  const ti = useTranslations('adminCorpus.inbox');
  return props.turned ? (
    // Stacked, each line on the actions column's edge (its start on a phone, its end from sm up),
    // like the single-word actions under it; side by side, the badge started between lines.
    <span className="flex flex-col items-start sm:items-end mono text-small">
      <span className="text-(--color-acid)">{ti('alreadyNote')}</span>
      <Link href="/admin/wiki" ref={props.justTurned ? focusOnMount : undefined} className="sm-hit inline-flex items-center text-(--color-ink) underline underline-offset-4 hover:decoration-2">{ti('seeNotes')}</Link>
    </span>
  ) : (
    // An outline, not a filled block: every row has one, and the screen's one filled button is
    // the inbox box's own "put it in".
    <button
      type="button" ref={props.triggerRef} onClick={() => props.setMode(props.mode === 'promote' ? 'view' : 'promote')}
      data-testid={`raw-promote-${props.row.id}`} aria-label={`${props.label}: ${rowName(props.row)}`}
      className="sm-hit sm-btn sm-btn-outline sm-btn-sm"
    >
      {props.label}
    </button>
  );
}

function RawRowActions(props: RowActionsProps) {
  const t = useTranslations('adminCorpus.raw');
  const tt = useTranslations('adminCorpus.toast');
  const undo = useTrashUndo();
  const pending = usePendingRun();
  // A delete moves the item to the trash, so it does not ask first: the toast offers the restore.
  // Its own pending state: aria-busy + sm-pending while it runs, and a second press is ignored.
  // The row leaving moves focus to the next row's delete (focus-after-remove).
  const away = useFocusAfterRemove();
  const onDelete = () => pending.run(() => {
    away.arm();
    return runWith(() => props.actions.deleteRaw(props.row.id), () => undo(tt('rawDeleted'), props.row.id));
  });
  const name = rowName(props.row);
  // When an inline form closes, its trigger takes focus back (the form's buttons unmount).
  const triggers = { promote: useReturnFocus(props.mode === 'promote'), edit: useReturnFocus(props.mode === 'edit') };
  return (
    <div className="flex flex-row flex-wrap items-baseline gap-4 sm:flex-col sm:flex-nowrap sm:items-end sm:gap-2 shrink-0">
      <PromoteOrDone {...props} label={t('promoteToWiki')} triggerRef={triggers.promote} />
      <button
        type="button" ref={triggers.edit} onClick={() => props.setMode(props.mode === 'edit' ? 'view' : 'edit')}
        data-testid={`raw-edit-${props.row.id}`} aria-label={`${t('edit')}: ${name}`}
        className="sm-hit mono text-meta tracking-[0.12em] uppercase text-(--color-muted) hover:text-(--color-ink) hover:underline underline-offset-4 disabled:opacity-40"
      >
        {t('edit')}
      </button>
      <button
        type="button" ref={away.ref} data-remove="" onClick={onDelete} data-testid={`raw-delete-${props.row.id}`}
        aria-label={`${t('delete')}: ${name}`} aria-busy={pending.busy} className={`sm-pending ${DANGER_ACTION_CLASS}`}
      >{t('delete')}</button>
    </div>
  );
}

interface PromoteRowProps {
  row: RawAdminView;
  actions: CorpusActionsHook;
  onDone: () => void;
  onPromoted: () => void;
}

function PromoteRow(props: PromoteRowProps) {
  const toast = useToast();
  const tt = useTranslations('adminCorpus.toast');
  const ti = useTranslations('adminCorpus.inbox');
  const onSubmit = (input: PromoteInput) => void runWith(
    () => props.actions.promoteRaw(props.row.id, input),
    () => { toast.success(tt('promotedToWiki')); props.onPromoted(); },
  );
  return (
    <div className="mt-4 pt-4 border-t border-(--color-rule)">
      <p className="font-serif text-body text-(--color-muted) sm-measure mb-4">
        {ti.rich('promoteLead', { b: (c) => <b className="font-normal text-(--color-ink)">{c}</b> })}
      </p>
      <PromoteForm
        busy={props.actions.pending} failure={props.actions.failure}
        testidPrefix={`raw-promote-form-${props.row.id}`}
        onSubmit={onSubmit}
        onCancel={props.onDone}
      />
    </div>
  );
}

interface EditRowProps {
  row: RawAdminView;
  actions: CorpusActionsHook;
  onDone: () => void;
}

function EditRow(props: EditRowProps) {
  const [body, setBody] = useState(props.row.body);
  const [tagsRaw, setTagsRaw] = useState(props.row.tags.join(', '));
  // The private flag is not drawn; its value is kept and saved unchanged.
  const flagged = props.row.flagged_private;
  // Cover is saved together with the body — corpus.update replaces the whole payload for
  // non-hero fields, so sending only a cover would wipe the body (same reasoning as wiki/output).
  // The hero triad is fetched from the detail endpoint — list rows don't carry it.
  // **Without that fetch the form would show existing values as empty**, and the owner seeing
  // an empty "cover line" would assume none was ever set.
  const heroForm = useRawHeroForm(props.row.id, props.actions);
  const { cover, setCover, coverHeadline, coverHue } = heroForm;
  const toast = useToast();
  const tt = useTranslations('adminCorpus.toast');
  const onSave = () => void runWith(
    () => props.actions.updateRaw(props.row.id, {
      body,
      tags: tagsRaw.split(',').map((t) => t.trim()).filter((t) => t !== ''),
      flagged_private: flagged,
      ...heroInput(heroForm),
    }),
    () => { toast.success(tt('rawUpdated')); props.onDone(); },
  );
  const empty = useEmptyCheck(body);
  return (
    <div className="mt-4 space-y-4 border-t border-(--color-rule) pt-4" data-testid={`raw-edit-form-${props.row.id}`}>
      {/* The reason sits outside the field's <label>: it describes the box, it is not its name. */}
      <div><EditBodyField value={body} onChange={setBody} testid={`raw-edit-body-${props.row.id}`} empty={empty} /><EmptyReason id={empty.id} show={empty.show} className="block sm-status-line" /></div>
      {/* Assets panel — raw entries can also carry images and attachments (the assets table
          attaches by holder_id and has always been genre-agnostic). The dump box doesn't have
          this: at that point the entry doesn't exist yet, so there's nothing to attach to. */}
      <CorpusAssetsPanel
        genre="raw" entryID={props.row.id} testidPrefix={`raw-edit-form-${props.row.id}`}
        insertIntoBody={(md) => setBody(appendBlock(body, md))} dropFromBody={(assetID) => setBody(dropAssetRef(body, assetID))}
        onSetCover={setCover} coverAssetID={cover}
      />
      {/* The other two hero fields — same shared component as wiki/output, not a hand-copied
          version here. */}
      <HeroFields
        headline={coverHeadline} hue={coverHue}
        onHeadline={heroForm.setCoverHeadline} onHue={heroForm.setCoverHue}
        testid={`raw-edit-form-${props.row.id}`}
      />
      <EditTagsField value={tagsRaw} onChange={setTagsRaw} testid={`raw-edit-tags-${props.row.id}`} />
      <EditActions
        busy={props.actions.pending}
        onSave={empty.guard(onSave)} onCancel={props.onDone} name={rowName(props.row)}
        testidPrefix={`raw-edit-form-${props.row.id}`}
      />
    </div>
  );
}

// The save button stays enabled (MWG forms): an empty body says why under the box and takes focus.
function EditBodyField({
  value, onChange, testid, empty,
}: { value: string; onChange: (v: string) => void; testid: string; empty: ReturnType<typeof useEmptyCheck> }) {
  const t = useTranslations('adminCorpus.common');
  return (
    <label className="block">
      <span className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted) block mb-1">{t('body')}</span>
      {/* raw's inline editor has **its own copy** of the body field (it doesn't go through
          CorpusEntryForm — different fields), so UX-61 ("4 lines for body, a full page for
          metadata") has a third copy living here too. Found while taking screenshots against
          the real environment — fixing one spot doesn't fix the whole class. */}
      <textarea
        rows={14} value={value} onChange={(e) => onChange(e.target.value)}
        ref={empty.ref} aria-invalid={empty.show} aria-describedby={empty.show ? empty.id : undefined}
        data-testid={testid} spellCheck={false}
        className="w-full bg-transparent border border-(--color-muted) p-2 font-serif text-body resize-y min-h-32"
      />
    </label>
  );
}

function EditTagsField({
  value, onChange, testid,
}: { value: string; onChange: (v: string) => void; testid: string }) {
  const t = useTranslations('adminCorpus.common');
  return (
    <label className="block">
      <span className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted) block mb-1">{t('tagsLabel')}</span>
      <input
        type="text" value={value} onChange={(e) => onChange(e.target.value)}
        data-testid={testid} spellCheck={false}
        className="sm-field-input sm-mono"
      />
    </label>
  );
}

interface EditActionsProps {
  busy: boolean;
  onSave: () => void;
  onCancel: () => void;
  // name —— the row's words: several rows can be editing at once, so each cancel/save says whose.
  testidPrefix: string; name: string;
}

// Neither button is disabled while a save runs: cancel just closes the editor, and save is pending
// (aria-busy + sm-pending's "…", a repeat press ignored) with its words fixed.
function EditActions(props: EditActionsProps) {
  const t = useTranslations('adminCorpus.common');
  const pending = usePending(props.busy);
  return (
    <div className="sm-corpus-tracks flex-wrap justify-end pt-2">
      <button
        type="button" onClick={props.onCancel} aria-label={`${t('cancel')}: ${props.name}`}
        className="sm-hit sm-corpus-min1 text-right mono text-meta tracking-[0.12em] text-(--color-faint) hover:text-(--color-ink) hover:underline underline-offset-4"
      >
        {t('cancel')}
      </button>
      <button
        type="button" {...pending.props(props.onSave)} aria-label={`${t('save')}: ${props.name}`}
        data-testid={`${props.testidPrefix}-submit`}
        className="sm-hit sm-pending sm-corpus-min2 sm-btn sm-btn-solid sm-btn-sm justify-center"
      >
        {t('save')}
      </button>
    </div>
  );
}

