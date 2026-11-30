// OutputSection —— /admin/output. The most refined of the raw → wiki → output
// three layers. Design source: docs/design/project/admin.js OutputsSection:
// a 2-col card grid, each card topped with a cover-strip + visibility pill; the
// bottom row lays out provenance + actions. Visibility is derived from the
// existing schema: published=true → public; !published && show_as_source →
// unlisted; otherwise → private.

'use client';

import { useTranslations } from 'next-intl';
import { useRef, useState, type Ref } from 'react';

import { corpusHref } from '@standmeet/sdk';
import { LoadRegion } from '@/components/admin/ListPane';
import { HEADER_ACTION_CLS, SectionHeader } from '@/components/admin/SectionHeader';
import styles from '@/components/admin/sections/OutputSection.module.css';
import { CorpusViewToggle } from '@/components/admin/atoms/CorpusViewToggle';
import { useReturnFocus } from '@/components/admin/atoms/ConfirmDelete';
import { CorpusTreeGrid } from '@/components/admin/sections/corpus/CorpusTreeGrid';
import { useCorpusView } from '@/lib/admin/corpus-view';
import { CorpusEntryForm } from '@/components/admin/sections/corpus/CorpusEntryForm';
import { OutputEditForm } from '@/components/admin/sections/output/OutputRowForms';
import { ListSkeleton } from '@/components/skeletons/ListSkeleton';
import {
  useCorpusActions,
  type CorpusActionsHook,
  type CorpusEntryInput,
} from '@/lib/admin/use-corpus-actions';
import {
  pickOutputBodyState, useOutput, loadOutputTreeChildren,
  type OutputHook, type OutputSummary,
} from '@/lib/admin/use-output';
import { totalLabel } from '@/lib/state/create-paged-store';
import { runWith } from '@/lib/admin/use-corpus-form';
import { DANGER_ACTION_CLASS, usePendingRun, useTrashUndo } from '@/lib/ui/danger-action';
import { useFocusAfterRemove } from '@/lib/ui/focus-after-remove';
import { focusFirstField } from '@/lib/ui/focus-first-field';
import { TIER_TONE, type Reach } from '@/lib/ui/tier-tone';
import { useEffectErrorToast, useToast } from '@/lib/ui/toast';

export function OutputSection() {
  const hook = useOutput();
  const actions = useCorpusActions();
  useEffectErrorToast(actions.error);
  return (
    <>
      <Header hook={hook} actions={actions} />
      <Intro />
      <OutputBody hook={hook} actions={actions} />
    </>
  );
}

function Header({ hook, actions }: { hook: OutputHook; actions: CorpusActionsHook }) {
  const tk = useTranslations('adminCorpus.kicker');
  const tc = useTranslations('adminCorpus.count');
  const [creating, setCreating] = useState(false);
  const formRef = useRef<HTMLDivElement | null>(null);
  // Enabled while the form is open: a second press moves focus to the form's first field.
  const onNew = () => (creating ? focusFirstField(formRef.current) : setCreating(true));
  // The form closing (create or cancel) unmounts the focused control: focus returns to NEW OUTPUT.
  const newRef = useReturnFocus(creating);
  return (
    <>
      <SectionHeader
        kicker={tk('output')}
        slug="output"
        count={totalLabel(hook.total, (n) => tc('artifacts', { n }))}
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

// Intro —— `slugPath` goes through an ICU parameter, not a rich tag: that part of
// the copy is a literal `<slug>`; writing it straight into the message would get
// eaten by the rich-tag parser as a tag (the catalog entry uses ICU single-quote
// escaping `'<'` to emit a literal angle bracket).
function Intro() {
  const t = useTranslations('adminCorpus.output');
  return (
    // `block`: as a direct child of the page grid this would otherwise be a grid, and each inline
    // span of the sentence would become its own row. Seven columns = a readable measure.
    <p className="block font-serif text-body text-(--color-muted) mb-6 lg:col-span-7">
      {t.rich('intro', {
        slugPath: t('slugPath'),
        code: (c) => <span className="mono text-(--color-ink)">{c}</span>,
        // The tag names are the catalog's (ink = everyone, amber = people with a code, violet =
        // only me); the tone is the product-wide tier tone.
        ink: (c) => <span className={`mono ${TIER_TONE.all}`}>{c}</span>,
        amber: (c) => <span className={`mono ${TIER_TONE.codes}`}>{c}</span>,
        violet: (c) => <span className={`mono ${TIER_TONE.me}`}>{c}</span>,
      })}
    </p>
  );
}

// NewBtn —— one create: the form has no format field, so a PDF and a web page start the same way.
// Two columns wide, so it starts and ends on column lines.
function NewBtn({ onClick, btnRef }: { onClick: () => void; btnRef: Ref<HTMLButtonElement> }) {
  const t = useTranslations('adminCorpus.output');
  return (
    <button
      type="button" onClick={onClick} ref={btnRef}
      data-testid="output-new-btn"
      className={`sm-corpus-min2 justify-center ${HEADER_ACTION_CLS} ${styles.newOutput}`}
    >
      {t('newOutput')}
    </button>
  );
}

function CreateForm({ actions, onDone }: { actions: CorpusActionsHook; onDone: () => void }) {
  const toast = useToast();
  const ta = useTranslations('adminCorpus.action');
  const tt = useTranslations('adminCorpus.toast');
  const onSubmit = (input: CorpusEntryInput) => void runWith(
    () => actions.createOutput(input),
    () => { toast.success(tt('outputCreated')); onDone(); },
  );
  return (
    <CorpusEntryForm
      busy={actions.pending} failure={actions.failure}
      submitLabel={ta('createOutput')}
      testidPrefix="output-create"
      parentList="/corpus/output"
      onSubmit={onSubmit}
      onCancel={onDone}
    />
  );
}

function OutputBody({ hook, actions }: { hook: OutputHook; actions: CorpusActionsHook }) {
  // Loading and error share one LoadRegion here, so the role="status" node is mounted from the
  // first load and a failure is announced when it replaces the skeleton.
  const map = {
    loading: <LoadRegion><ListSkeleton count={3} /></LoadRegion>,
    error: <LoadRegion><ErrorBlock message={hook.error ?? ''} /></LoadRegion>,
    empty: <EmptyState />,
    list: <OutputList page={hook} actions={actions} />,
  } as const;
  return map[pickOutputBodyState(hook)];
}

// OutputList —— tree ⇄ grid toggle over the same cover-strip cards. Output entries
// carry parent_id/path like the rest of the corpus, so hierarchy is a real view.
function OutputList({ page, actions }: { page: OutputHook; actions: CorpusActionsHook }) {
  const [view, setView] = useCorpusView('output');
  return (
    <>
      <div className="flex justify-end mb-4">
        <CorpusViewToggle view={view} onChange={setView} />
      </div>
      <CorpusTreeGrid
        view={view} rows={page.items} more={page} testid="output-list"
        rowTestid={(r) => `output-row-${r.id}`}
        loadChildren={loadOutputTreeChildren}
        renderCard={(row) => <OutputCard entry={row} actions={actions} />}
      />
    </>
  );
}

function ErrorBlock({ message }: { message: string }) {
  const ts = useTranslations('adminCorpus.states');
  return (
    <div className="flex flex-col gap-2 py-6 border-t border-(--color-rule)" data-testid="output-error">
      <p className="font-serif text-lead text-(--color-accent)">{ts('outputsFailed')}</p>
      <p className="font-serif text-body text-(--color-muted)">{ts('failedBody')}</p>
      <p className="mono text-meta text-(--color-faint)">{message}</p>
    </div>
  );
}

function EmptyState() {
  const t = useTranslations('adminCorpus.output');
  const ts = useTranslations('adminCorpus.states');
  return (
    <div className="flex flex-col gap-2 py-6 border-t border-dashed border-(--color-rule)">
      <p className="font-serif text-lead text-(--color-ink)">{ts('outputsEmpty')}</p>
      <p className="block font-serif text-body text-(--color-muted) sm-measure">
        {t.rich('empty', { tool: (c) => <span className="mono">{c}</span> })}
      </p>
    </div>
  );
}

type Visibility = 'public' | 'unlisted' | 'private';

function deriveVisibility(entry: OutputSummary): Visibility {
  return entry.published ? 'public' : (entry.show_as_source ? 'unlisted' : 'private');
}

// EDITING_CLS —— marks the card open for edit, so the header's NEW OUTPUT can step down (module css).
const EDITING_CLS: Record<string, string> = { true: styles.editing ?? '', false: '' };

function OutputCard({
  entry, actions,
}: { entry: OutputSummary; actions: CorpusActionsHook }) {
  const [editing, setEditing] = useState(false);
  // The edit form closing (save or cancel) unmounts the focused control: focus returns to EDIT.
  const editRef = useReturnFocus(editing);
  const visibility = deriveVisibility(entry);
  return (
    <article data-row="output" className={`pt-4 ${EDITING_CLS[String(editing)] ?? ''}`}>
      <CoverStrip entry={entry} visibility={visibility} />
      <CardBody entry={entry} actions={actions} editing={editing} setEditing={setEditing} editRef={editRef} />
    </article>
  );
}

function CoverStrip({ entry, visibility }: { entry: OutputSummary; visibility: Visibility }) {
  const t = useTranslations('adminCorpus.output');
  return (
    // The cover is a band of colour with no words on it; the words sit under it on the column line
    // (text laid over the band needed an inset, which put it off the line).
    <div className="flex flex-col gap-2">
      <div className={`h-2 ${styles.coverGradient}`} aria-hidden="true" />
      <div className="flex items-baseline justify-between gap-3">
        <span className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted)">
          {t('coverKicker', { visibility })}
        </span>
        <VisibilityPill visibility={visibility} />
      </div>
      <span className="font-serif text-title text-(--color-ink) line-clamp-1">
        {entry.title}
      </span>
    </div>
  );
}

// VisibilityPill —— who can read the output, in the same three tiers as a note.
const REACH: Record<Visibility, { name: Reach; tone: string }> = {
  public: { name: 'all', tone: `border-current ${TIER_TONE.all}` },
  unlisted: { name: 'codes', tone: `border-current ${TIER_TONE.codes}` },
  private: { name: 'me', tone: `border-current ${TIER_TONE.me}` },
};

function VisibilityPill({ visibility }: { visibility: Visibility }) {
  const tr = useTranslations('adminCorpus.reach');
  const r = REACH[visibility];
  return (
    <span className={`mono text-meta tracking-[0.08em] border ${r.tone} px-2 py-1`}>
      {tr(r.name)}
    </span>
  );
}

type CardProps = {
  entry: OutputSummary; actions: CorpusActionsHook; editing: boolean;
  setEditing: (b: boolean) => void; editRef: Ref<HTMLButtonElement>;
};

function CardBody({ entry, actions, editing, setEditing, editRef }: CardProps) {
  return (
    <div>
      <Tags tags={entry.tags} />
      <StatsRow />
      <CardFoot entry={entry} actions={actions} editing={editing} setEditing={setEditing} editRef={editRef} />
      {editing ? <OutputEditForm entry={entry} actions={actions} onDone={() => setEditing(false)} /> : null}
    </div>
  );
}

function StatsRow() {
  const t = useTranslations('adminCorpus.output');
  return (
    <div className="mono text-meta tracking-[0.06em] text-(--color-faint) mt-2 flex items-baseline gap-2">
      <span>{t('views')}</span>
      <span>·</span>
      <span>{t('downloads')}</span>
    </div>
  );
}

function CardFoot({ entry, actions, editing, setEditing, editRef }: CardProps) {
  return (
    <div className="flex justify-between items-baseline mt-3 pt-3 border-t border-(--color-rule)/60">
      <FootSlug entry={entry} />
      {editing ? null : <FootActions entry={entry} actions={actions} onEdit={() => setEditing(true)} editRef={editRef} />}
    </div>
  );
}

function FootSlug({ entry }: { entry: OutputSummary }) {
  const t = useTranslations('adminCorpus.output');
  return (
    <span className="mono text-meta tracking-[0.04em] text-(--color-faint)">
      {t('pathPrefix')}{entry.path ?? entry.id}
    </span>
  );
}

function FootActions({
  entry, actions, onEdit, editRef,
}: { entry: OutputSummary; actions: CorpusActionsHook; onEdit: () => void; editRef: Ref<HTMLButtonElement> }) {
  const t = useTranslations('adminCorpus.output');
  return (
    // Each action is one column wide with the gutter between, so each starts and ends on a line. A
    // wrapped action stays on the row's end edge (justify-end). A <button> resets text-transform, so
    // edit carries `uppercase` itself, the same case as DELETE.
    <div className="sm-corpus-tracks flex-wrap justify-end mono text-meta tracking-[0.12em] uppercase">
      <button
        type="button" onClick={onEdit} ref={editRef} data-testid={`output-edit-${entry.id}`}
        aria-label={`${t('edit')}: ${entry.title}`}
        className="sm-hit inline-flex items-center justify-end sm-corpus-min1 text-right uppercase text-(--color-muted) hover:text-(--color-ink) hover:underline underline-offset-4"
      >
        {t('edit')}
      </button>
      {/* Delete before the conditional view-live link, so delete keeps its place on every card. */}
      <DeleteBtn entry={entry} actions={actions} />
      <ViewLiveLink path={entry.path} indexed={entry.published} title={entry.title} />
    </div>
  );
}


function Tags({ tags }: { tags: readonly string[] }) {
  return tags.length === 0 ? null : (
    <div className="mt-2 sm-corpus-run">
      {tags.map((t) => (
        <span key={t} className="mono text-meta tracking-[0.08em] text-(--color-muted)">#{t}</span>
      ))}
    </div>
  );
}

// The name carries the output ("<preview live>: <title>"), so a grid of cards does not repeat one
// link name. The ↗ sits on the inner words span: on the inline-flex link it is a flex item that the
// underline runs under.
function ViewLiveLink({ path, indexed, title }: { path?: string | null; indexed: boolean; title: string }) {
  const t = useTranslations('adminCorpus.output');
  return indexed && path ? (
    <a
      href={corpusHref({ genre: 'output', path })} target="_blank" rel="noreferrer"
      data-testid="output-view-live"
      aria-label={`${t('previewLive')}: ${title}`}
      className="sm-hit inline-flex items-center justify-end sm-corpus-min1 text-right text-(--color-ink) underline underline-offset-4 hover:decoration-2"
    >
      <span className="sm-g-out">{t('previewLive')}</span>
    </a>
  ) : null;
}

function DeleteBtn({ entry, actions }: { entry: OutputSummary; actions: CorpusActionsHook }) {
  const t = useTranslations('adminCorpus.common');
  const tt = useTranslations('adminCorpus.toast');
  const undo = useTrashUndo();
  // A delete moves the output to the trash, so it does not ask first: the toast offers the restore.
  // A second press while it runs is ignored; aria-busy + sm-pending show it is running.
  const pending = usePendingRun();
  // The row leaving moves focus to the next row's delete (focus-after-remove).
  const away = useFocusAfterRemove();
  const onClick = () => pending.run(() => {
    away.arm();
    return runWith(() => actions.deleteOutput(entry.id), () => undo(tt('outputDeleted'), entry.id));
  });
  return (
    <button
      type="button" ref={away.ref} data-remove="" onClick={onClick} data-testid={`output-delete-${entry.id}`}
      aria-label={`${t('deleteX')}: ${entry.title}`} aria-busy={pending.busy}
      className={`sm-hit sm-pending ${DANGER_ACTION_CLASS} sm-corpus-min1 justify-end text-right`}
    >
      {t('deleteX')}
    </button>
  );
}

