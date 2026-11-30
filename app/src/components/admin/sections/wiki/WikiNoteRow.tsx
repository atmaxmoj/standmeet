// WikiNoteRow —— one note in the notes list, and the receipt a save leaves behind.
//
// A row answers two questions: what the note says, and who can read it (people with a code ·
// everyone). Wide, they sit side by side; narrow, they stack and each names itself
// (grid-corpus.css, .sm-note-*).

'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useRef, useState, type RefObject } from 'react';

import { corpusHref } from '@standmeet/sdk';
import { Chip } from '@/components/admin/atoms/Chip';
import { useReturnFocus } from '@/components/admin/atoms/ConfirmDelete';
import { WikiEditForm, WikiPromoteRow } from '@/components/admin/sections/wiki/WikiRowForms';
import { pickExcerpt } from '@/lib/admin/corpus-tree';
import type { CorpusActionsHook } from '@/lib/admin/use-corpus-actions';
import { runWith } from '@/lib/admin/use-corpus-form';
import { useParentPublished } from '@/lib/admin/use-parent-published';
import type { WikiSummary } from '@/lib/admin/use-wiki';
import { TIER_TONE, type Reach } from '@/lib/ui/tier-tone';
import { useStamp } from '@/lib/ui/use-stamp';
import { usePendingRun, useTrashUndo } from '@/lib/ui/danger-action';
import { useFocusAfterRemove } from '@/lib/ui/focus-after-remove';

export const LABEL = 'mono text-meta tracking-[0.14em] uppercase text-(--color-muted)';
const ACTION = 'text-(--color-muted) hover:text-(--color-ink) hover:underline underline-offset-4';
const DANGER_HOVER = 'text-(--color-muted) hover:text-(--color-accent) hover:underline underline-offset-2';

export type Tier = Exclude<Reach, 'me'>;
const TIER_OF: Record<string, Tier> = { true: 'all', false: 'codes' };

// tierOf —— the product holds two reach states for a note: on its page (everyone) or not (people
// with a code can still read it). "Only me" is not offered until the product can store it.
export function tierOf(row: WikiSummary): Tier {
  return TIER_OF[String(row.published)] ?? 'codes';
}

// SavedReceipt —— the confirmation a save happened, and the next step that proves it worked:
// asking the page as a visitor would. Shared by "write a note" and "edit".
// The live region is always mounted and only its content changes: a region that is mounted together
// with its text is not reliably announced (MWG accessibility, live regions).
export function SavedReceipt({ title, onClose }: { title: string | null; onClose: () => void }) {
  return (
    <div role="status">
      {title === null ? null : <SavedReceiptBody title={title} onClose={onClose} />}
    </div>
  );
}

function SavedReceiptBody({ title, onClose }: { title: string; onClose: () => void }) {
  const t = useTranslations('adminCorpus.notes');
  return (
    <div
      data-testid="wiki-saved-receipt"
      className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 py-4 mb-6 border-y border-(--color-ink)"
    >
      <p className="font-serif text-body text-(--color-ink)">
        {t.rich('saved', { title, i: (c) => <span className="italic">{c}</span> })}
      </p>
      <span className="sm-corpus-tracks">
        <Link href="/admin/preview" className="sm-hit sm-g-next mono text-small text-(--color-ink) underline underline-offset-4 hover:decoration-2">
          {t('askAsVisitor')}
        </Link>
        <button type="button" onClick={onClose} aria-label={`${t('done')}: ${title}`} className={`sm-hit mono text-small ${ACTION}`}>{t('done')}</button>
      </span>
    </div>
  );
}

type RowMode = 'view' | 'edit' | 'promote';

export function WikiCard({
  entry, actions, childCount, hasChildren = false,
}: {
  entry: WikiSummary; actions: CorpusActionsHook;
  childCount: number; hasChildren?: boolean;
}) {
  const [mode, setMode] = useState<RowMode>('view');
  const [saved, setSaved] = useState<string | null>(null);
  const ref = useOpenInView(mode);
  // A closed form gives focus back to the trigger that opened it (the form's buttons unmount).
  const triggers = { edit: useReturnFocus(mode === 'edit'), promote: useReturnFocus(mode === 'promote') };
  return (
    <article ref={ref} data-row="wiki" className={`sm-note-card border-t border-(--color-rule) py-4 scroll-mt-16 ${OPEN_CLASS[mode]}`}>
      <div className="sm-note-row">
        <div className="sm-note-main">
          <WikiHead entry={entry} childCount={childCount} hasChildren={hasChildren} />
          <WikiExcerpt excerpt={entry.excerpt} preview={entry.preview ?? ''} />
          <WikiTagsAndMeta entry={entry} />
        </div>
        <ReachCell entry={entry} />
      </div>
      {/* The actions come after both answers, so a stacked row reads note → reach → act. */}
      <RowActions entry={entry} mode={mode} actions={actions} setMode={setMode} childCount={childCount} triggers={triggers} />
      <SavedReceipt title={saved} onClose={() => { setSaved(null); triggers.edit.current?.focus(); }} />
      <InlineForms
        entry={entry} mode={mode} actions={actions} setMode={setMode}
        onSaved={() => setSaved(entry.title)}
      />
    </article>
  );
}

// On a phone an open form takes the row's place (grid-corpus.css, .sm-note-open) ...
const OPEN_CLASS: Record<RowMode, string> = { view: '', edit: 'sm-note-open', promote: 'sm-note-open' };
const NARROW = '(max-width: 767px)';

function opensOnPhone(mode: RowMode): boolean {
  return mode !== 'view' && window.matchMedia(NARROW).matches;
}

// ... and the card's top is brought to the top of the screen, so the first field is in view
// where the owner tapped "edit".
function useOpenInView(mode: RowMode) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    (opensOnPhone(mode) ? ref.current : null)?.scrollIntoView({ block: 'start' });
  }, [mode]);
  return ref;
}

function InlineForms({
  entry, mode, actions, setMode, onSaved,
}: {
  entry: WikiSummary; mode: RowMode; actions: CorpusActionsHook;
  setMode: (m: RowMode) => void; onSaved: () => void;
}) {
  const map = {
    view: null,
    edit: <WikiEditForm entry={entry} actions={actions} onDone={() => setMode('view')} onSaved={onSaved} />,
    promote: <WikiPromoteRow entry={entry} actions={actions} onDone={() => setMode('view')} />,
  } as const;
  return map[mode];
}

function WikiHead({
  entry, childCount, hasChildren,
}: { entry: WikiSummary; childCount: number; hasChildren: boolean }) {
  return (
    <h2 className="font-serif text-lead font-normal text-(--color-ink) m-0 mb-2">
      {entry.title}
      <UnderIt show={hasChildren} n={childCount} />
    </h2>
  );
}

function UnderIt({ show, n }: { show: boolean; n: number }) {
  const t = useTranslations('adminCorpus.notes');
  return show ? (
    <span className="ml-2 mono text-meta tracking-[0.08em] text-(--color-faint) align-middle">
      {t('underIt', { n })}
    </span>
  ) : null;
}

function WikiExcerpt({ excerpt, preview }: { excerpt: string; preview: string }) {
  const text = pickExcerpt(excerpt, preview);
  return text ? (
    <p className="font-serif text-body text-(--color-muted) mb-3 line-clamp-2">{text}</p>
  ) : null;
}

// ReachCell —— who can read this note, with the warning when it reaches further than its parent.
function ReachCell({ entry }: { entry: WikiSummary }) {
  const t = useTranslations('adminCorpus.reach');
  const tier = tierOf(entry);
  return (
    <div className="sm-note-reach flex flex-col gap-1" data-testid={`wiki-reach-${entry.id}`}>
      <span className={`sm-note-label ${LABEL}`}>{t('heading')}</span>
      <span className={`mono text-small ${TIER_TONE[tier]}`}>{t(tier)}</span>
      <FurtherWarning entry={entry} />
    </div>
  );
}

// The warning shows only for a note everyone can read under a parent that only people with a code
// can read: the parent's own tier is read, not assumed.
function FurtherWarning({ entry }: { entry: WikiSummary }) {
  const t = useTranslations('adminCorpus.notes');
  const parentPublished = useParentPublished(entry.published ? entry.parent_id : null);
  return parentPublished === false ? (
    <span className="font-serif text-small text-(--color-amber)">{t('further')}</span>
  ) : null;
}

function WikiTagsAndMeta({ entry }: { entry: WikiSummary }) {
  const t = useTranslations('adminCorpus.notes');
  const stamp = useStamp();
  return (
    <div className="sm-corpus-run mt-2">
      {entry.tags.map((tag) => <Chip key={tag}>{tag}</Chip>)}
      {/* Search hits carry no date; a bare "written" says nothing, so it is left out. */}
      {entry.created_at !== '' && (
        <span className="mono text-meta tracking-[0.06em] text-(--color-faint)">
          {t('written', { date: stamp.day(entry.created_at) })}
        </span>
      )}
    </div>
  );
}

interface ActionsProps {
  entry: WikiSummary;
  mode: RowMode;
  actions: CorpusActionsHook;
  setMode: (m: RowMode) => void;
  childCount: number;
  triggers: Triggers;
}

type Triggers = { edit: RefObject<HTMLButtonElement | null>; promote: RefObject<HTMLButtonElement | null> };

function RowActions({ mode, ...rest }: ActionsProps) {
  return mode === 'view' ? <ActionRow {...rest} /> : null;
}

function ActionRow({
  entry, actions, setMode, childCount, triggers,
}: Omit<ActionsProps, 'mode'>) {
  const t = useTranslations('adminCorpus.wiki');
  return (
    <div className="mt-3 sm-corpus-run-wide mono text-small">
      <RowBtn label={t('edit')} name={entry.title} testid={`wiki-edit-${entry.id}`} onClick={() => setMode('edit')} btnRef={triggers.edit} />
      <RowBtn label={t('promoteToOutput')} name={entry.title} testid={`wiki-promote-${entry.id}`} onClick={() => setMode('promote')} btnRef={triggers.promote} />
      {/* Delete before the conditional link, so delete keeps one place on every row. */}
      <DeleteBtn entry={entry} actions={actions} childCount={childCount} />
      <ViewLiveLink path={entry.path} indexed={entry.published} name={entry.title} />
    </div>
  );
}

function ViewLiveLink({ path, indexed, name }: { path?: string | null; indexed: boolean; name: string }) {
  const t = useTranslations('adminCorpus.wiki');
  return indexed && path ? (
    <a
      href={corpusHref({ genre: 'wiki', path })} target="_blank" rel="noreferrer"
      aria-label={`${t('viewLive')}: ${name}`}
      data-testid="wiki-view-live" className={`sm-hit inline-flex items-center ${ACTION}`}
    >
      <span className="sm-g-out">{t('viewLive')}</span>
    </a>
  ) : null;
}

// `name` is the note's title: "edit: <title>" tells one row's edit from the next to a screen reader.
function RowBtn({ label, name, onClick, testid, btnRef }: {
  label: string; name: string; onClick: () => void; testid: string; btnRef: RefObject<HTMLButtonElement | null>;
}) {
  return (
    // Start-aligned: in a 44px touch box the word starts on the same edge as the delete under it.
    <button type="button" ref={btnRef} onClick={onClick} data-testid={testid} aria-label={`${label}: ${name}`} className={`sm-hit inline-flex items-center justify-start text-left ${ACTION}`}>
      {label}
    </button>
  );
}

function DeleteBtn({
  entry, actions, childCount,
}: { entry: WikiSummary; actions: CorpusActionsHook; childCount: number }) {
  const t = useTranslations('adminCorpus.notes');
  const tcf = useTranslations('adminCorpus.confirm');
  const tt = useTranslations('adminCorpus.toast');
  const undo = useTrashUndo();
  const pending = usePendingRun();
  // A delete moves the note (and the notes under it) to the trash, so it does not ask first. The
  // toast says how many notes went with it and offers the restore, which brings the subtree back.
  const warn = childCount > 0 ? tcf('deleteWikiChildren', { n: childCount }) : '';
  // The row leaving moves focus to the next row's delete (focus-after-remove).
  const away = useFocusAfterRemove();
  const onClick = () => pending.run(() => {
    away.arm();
    return runWith(() => actions.deleteWiki(entry.id), () => undo(`${tt('wikiDeleted')}.${warn}`, entry.id));
  });
  return (
    <button
      type="button" ref={away.ref} data-remove="" onClick={onClick} data-testid={`wiki-delete-${entry.id}`}
      aria-label={`${t('delete')}: ${entry.title}`} aria-busy={pending.busy}
      // Same case and size as the other row actions; red only on hover. sm-pending dims it and adds
      // "…" while the delete runs.
      className={`sm-hit sm-pending inline-flex items-center justify-start text-left ${DANGER_HOVER}`}
    >
      {t('delete')}
    </button>
  );
}
