// SubjectivitySection —— /admin/subjectivity. **Same as the other genres**: create / edit / attach files.
//
// It used to have zero admin UI (only MCP could write it), and that wasn't a product decision —
// just a preference that had been baked into the code. Now it runs through the same pipeline as
// wiki / output: the same CorpusEntryForm, the same asset area, the same `/corpus/{genre}` route.
// There is **not a single `if genre === 'subjectivity'`** in this file, which is exactly what
// "it's not a special case, just the fourth genre" should look like.

'use client';

import { useTranslations } from 'next-intl';
import { useRef, useState, type Ref } from 'react';

import { LoadRegion } from '@/components/admin/ListPane';
import { useReturnFocus } from '@/components/admin/atoms/ConfirmDelete';
import { HEADER_ACTION_CLS, SectionHeader } from '@/components/admin/SectionHeader';
import { Chip } from '@/components/admin/atoms/Chip';
import { CorpusViewToggle } from '@/components/admin/atoms/CorpusViewToggle';
import { CorpusTreeGrid } from '@/components/admin/sections/corpus/CorpusTreeGrid';
import { CorpusAssetsPanel } from '@/components/admin/sections/corpus/CorpusAssetsPanel';
import { CorpusEntryForm } from '@/components/admin/sections/corpus/CorpusEntryForm';
import { ListSkeleton } from '@/components/skeletons/ListSkeleton';
import { useCorpusView } from '@/lib/admin/corpus-view';
import {
  useCorpusActions, type CorpusActionsHook, type CorpusEntryInput,
} from '@/lib/admin/use-corpus-actions';
import { useSubjectivityDetail } from '@/lib/admin/use-corpus-detail';
import { runWith } from '@/lib/admin/use-corpus-form';
import {
  useSubjectivity, loadSubjectivityTreeChildren, type SubjectivityEntry,
} from '@/lib/admin/use-subjectivity';
import { totalLabel } from '@/lib/state/create-paged-store';
import { focusFirstField } from '@/lib/ui/focus-first-field';
import { useEffectErrorToast, useToast } from '@/lib/ui/toast';

export function SubjectivitySection() {
  const hook = useSubjectivity();
  const actions = useCorpusActions();
  useEffectErrorToast(actions.error);
  return (
    <>
      <Header hook={hook} actions={actions} />
      <Intro />
      <Body hook={hook} actions={actions} />
    </>
  );
}

function Header(
  { hook, actions }: { hook: SubjectivityHookT; actions: CorpusActionsHook },
) {
  const tk = useTranslations('adminCorpus.kicker');
  const tc = useTranslations('adminCorpus.count');
  const [creating, setCreating] = useState(false);
  const formRef = useRef<HTMLDivElement | null>(null);
  // Enabled while the form is open: a second press moves focus to the form's first field.
  const onNew = () => (creating ? focusFirstField(formRef.current) : setCreating(true));
  // The form closing (create or cancel) unmounts the focused control: focus returns to NEW.
  const newRef = useReturnFocus(creating);
  return (
    <>
      <SectionHeader
        kicker={tk('subjectivity')}
        slug="subjectivity"
        count={totalLabel(hook.page.total, (n) => tc('notes', { n }))}
        action={<NewBtn onClick={onNew} btnRef={newRef} />}
      />
      {creating ? (
        <div ref={formRef} className="mb-6 pb-6 border-b border-(--color-rule)">
          <CreateForm actions={actions} onDone={() => setCreating(false)} />
        </div>
      ) : null}
    </>
  );
}

type SubjectivityHookT = ReturnType<typeof useSubjectivity>;

function NewBtn({ onClick, btnRef }: { onClick: () => void; btnRef: Ref<HTMLButtonElement> }) {
  const t = useTranslations('adminCorpus.subjectivity');
  return (
    <button
      type="button" onClick={onClick} ref={btnRef}
      data-testid="subjectivity-new-btn"
      className={HEADER_ACTION_CLS}
    >
      {t('new')}
    </button>
  );
}

function CreateForm(
  { actions, onDone }: { actions: CorpusActionsHook; onDone: () => void },
) {
  const toast = useToast();
  const ta = useTranslations('adminCorpus.action');
  const tt = useTranslations('adminCorpus.toast');
  const onSubmit = (input: CorpusEntryInput) => void runWith(
    () => actions.createSubjectivity(input),
    () => { toast.success(tt('subjectivityCreated')); onDone(); },
  );
  return (
    <CorpusEntryForm
      busy={actions.pending} failure={actions.failure}
      submitLabel={ta('createNote')}
      testidPrefix="subjectivity-create"
      onSubmit={onSubmit}
      onCancel={onDone}
    />
  );
}

function Intro() {
  const t = useTranslations('adminCorpus.subjectivity');
  return (
    <p className="block font-serif text-body text-(--color-muted) mb-6 lg:col-span-7">
      {t('intro')}
    </p>
  );
}

function Body(
  { hook, actions }: { hook: SubjectivityHookT; actions: CorpusActionsHook },
) {
  const map = {
    // One LoadRegion at this position for both: the live region is mounted from the first load.
    loading: <LoadRegion><ListSkeleton count={3} /></LoadRegion>,
    error: <LoadRegion><ErrorBlock message={hook.page.error ?? ''} /></LoadRegion>,
    empty: <EmptyState />,
    list: <ReadyBody hook={hook} actions={actions} />,
  } as const;
  return map[hook.state];
}

// ReadyBody —— the tree/grid, same as wiki/output/raw: a lazy hierarchy from
// /corpus/subjectivity/tree (tree view) or the flat card wall over the paged list (grid view).
function ReadyBody(
  { hook, actions }: { hook: SubjectivityHookT; actions: CorpusActionsHook },
) {
  const [view, setView] = useCorpusView('subjectivity');
  return (
    <>
      <div className="flex justify-end mb-4">
        <CorpusViewToggle view={view} onChange={setView} />
      </div>
      <CorpusTreeGrid
        view={view} rows={hook.page.items} more={hook.page} testid="subjectivity-list"
        rowTestid={(r) => `subjectivity-row-${r.id}`}
        loadChildren={loadSubjectivityTreeChildren}
        renderCard={(row) => <NoteCard row={row} actions={actions} />}
      />
    </>
  );
}

function ErrorBlock({ message }: { message: string }) {
  const ts = useTranslations('adminCorpus.states');
  return (
    <div className="flex flex-col gap-2 py-6 border-t border-(--color-rule)" data-testid="subjectivity-error">
      <p className="font-serif text-lead text-(--color-accent)">{ts('thinkFailed')}</p>
      <p className="font-serif text-body text-(--color-muted)">{ts('failedBody')}</p>
      <p className="mono text-meta text-(--color-faint)">{message}</p>
    </div>
  );
}

function EmptyState() {
  const t = useTranslations('adminCorpus.subjectivity');
  const ts = useTranslations('adminCorpus.states');
  return (
    <div className="flex flex-col gap-2 py-6 border-t border-dashed border-(--color-rule)" data-testid="subjectivity-empty">
      <p className="font-serif text-lead text-(--color-ink)">{ts('thinkEmpty')}</p>
      <p className="font-serif text-body text-(--color-muted) sm-measure">{t('empty')}</p>
    </div>
  );
}

// NoteCard —— one node in the tree/grid (CorpusTreeGrid wraps it with the row testid + indent).
// The tree's own toggle (sm-g-more, aria-expanded) says a note has children; the card adds no second
// marker (▸ / ▾ only mark a disclosure's state). Edit is inline.
function NoteCard(
  { row, actions }: { row: SubjectivityEntry; actions: CorpusActionsHook },
) {
  const ts = useTranslations('adminCorpus.states');
  const [editing, setEditing] = useState(false);
  // The form closing (save or cancel) unmounts the focused control: focus returns to EDIT.
  const editRef = useReturnFocus(editing);
  return (
    <article className="border-t border-(--color-rule) py-4">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id={`subjectivity-title-${row.id}`} className="font-serif text-lead font-normal text-(--color-ink) m-0 flex-1">
          {row.title}
        </h2>
        <EditToggle open={editing} onClick={() => setEditing(!editing)} id={row.id} btnRef={editRef} />
      </div>
      <NotePreview preview={row.preview} />
      {/* Who can read it, in the tiers every note uses. The row does not say whether it is listed as
          a source; the edit form does. */}
      <p className="mono text-meta text-(--color-muted) mt-2">
        {ts.rich('thinkReach', { b: (c) => <span className="text-(--color-ink)">{c}</span> })}
      </p>
      <NoteTags tags={row.tags} />
      {editing ? <EditForm row={row} actions={actions} onDone={() => setEditing(false)} /> : null}
    </article>
  );
}

function NotePreview({ preview }: { preview: string }) {
  return preview ? (
    <p className="font-serif text-body text-(--color-muted) mt-1 line-clamp-2">{preview}</p>
  ) : null;
}

function NoteTags({ tags }: { tags: readonly string[] }) {
  return tags.length === 0 ? null : (
    <div className="sm-corpus-run mt-2">
      {tags.map((t) => <Chip key={t}>{t}</Chip>)}
    </div>
  );
}

// EditToggle —— the words stay "edit"; aria-expanded says whether the form is open. The open form's
// own cancel closes it, so the row never shows a second CANCEL. Named "edit <title>" by its own
// words plus the note's heading (aria-labelledby, never a copied aria-label).
type EditToggleProps = { open: boolean; onClick: () => void; id: string; btnRef: Ref<HTMLButtonElement> };

function EditToggle({ open, onClick, id, btnRef }: EditToggleProps) {
  const t = useTranslations('adminCorpus.common');
  const btnId = `subjectivity-edit-btn-${id}`;
  return (
    <button
      type="button"
      ref={btnRef}
      id={btnId}
      onClick={onClick}
      data-testid={`subjectivity-edit-${id}`}
      aria-expanded={open}
      aria-labelledby={`${btnId} subjectivity-title-${id}`}
      className="sm-hit inline-flex items-center mono text-meta tracking-[0.12em] uppercase text-(--color-faint) hover:text-(--color-ink) hover:underline underline-offset-4 shrink-0"
    >
      {t('edit')}
    </button>
  );
}

function EditForm(
  { row, actions, onDone }: {
    row: SubjectivityEntry; actions: CorpusActionsHook; onDone: () => void;
  },
) {
  const toast = useToast();
  const t = useTranslations('adminCorpus.common');
  const tt = useTranslations('adminCorpus.toast');
  const detail = useSubjectivityDetail(row.id, actions);
  const onSubmit = (input: CorpusEntryInput) => void runWith(
    () => actions.updateSubjectivity(row.id, input),
    () => { toast.success(tt('subjectivityUpdated')); onDone(); },
  );
  const prefix = `subjectivity-edit-form-${row.id}`;
  return (
    <div className="mt-4 pt-4 border-t border-(--color-rule)" data-testid={`subjectivity-edit-slot-${row.id}`}>
      {detail ? (
        <div data-testid={`subjectivity-edit-loaded-${row.id}`}>
          <CorpusEntryForm
            initial={{
              title: detail.title, body: detail.body, tags: detail.tags,
              show_as_source: detail.show_as_source,
              cover_image_asset_id: detail.cover_image_asset_id,
              cover_headline: detail.cover_headline,
              cover_hue: detail.cover_hue,
            }}
            busy={actions.pending} failure={actions.failure}
            submitLabel={t('save')}
            testidPrefix={prefix}
            onSubmit={onSubmit}
            onCancel={onDone}
            renderAssets={(api) => (
              <CorpusAssetsPanel
                genre="subjectivity"
                entryID={row.id}
                testidPrefix={prefix}
                insertIntoBody={api.insertIntoBody}
                dropFromBody={api.dropFromBody}
                onSetCover={api.setCover}
                coverAssetID={api.coverAssetID}
              />
            )}
          />
        </div>
      ) : <LoadingLine />}
    </div>
  );
}

function LoadingLine() {
  const t = useTranslations('adminCorpus.common');
  return <p className="mono text-meta text-(--color-muted)">{t('loading')}</p>;
}
