// PuckComposer —— the full-page résumé composer (owner-chosen layout A): a top action bar
// (← drafts · based on · time left · preview PDF ↗ · Save · set as master ▾ · SEND) over the full-page
// Puck editor. Puck owns the editor state; Save persists the derived resume_content (the single
// canonical source — no separate puck_data copy); SEND freezes the draft into an application
// (auto-issued code + rendered PDF) and returns to /admin/drafts; "set as master" keeps the résumé
// as a master (docs/design/resume-masters.md). docs/design/resume-composer-puck.md (Q0 cutover).
//
// useComposerEdits is the editing half (dirty tracking, Save, the leave guard) — shared with the
// master editor (MasterComposer), which is the same composer without SEND or a code.

'use client';

import { useState, useRef, useEffect, useCallback, useId } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import type { Data } from '@measured/puck';

import {
  PuckResumeEditor, puckInitialData, deriveModel,
} from '@/components/admin/composer/PuckResumeEditor';
import { SaveAsMasterPopover } from '@/components/admin/composer/SaveAsMasterPopover';
import { ModalShell } from '@/components/admin/modals/ModalShell';
import { ComposerCodeContext } from '@/lib/admin/composer-code-context';
import { savePuckDraft, previewURL } from '@/lib/admin/save-draft';
import { commitDraft } from '@/lib/admin/commit-draft';
import { useDraftCheck, type DraftCheckHook } from '@/lib/admin/use-draft-check';
import { useComposerCode, type ComposerCode } from '@/lib/admin/use-composer-code';
import { hoursLeft } from '@/lib/admin/use-admin-drafts';
import type { DraftContext } from '@/lib/admin/draft-detail';
import { useActionState } from '@/lib/ui/use-action';
import { usePending } from '@/lib/ui/use-pending';
import { jsonEqual } from '@/lib/json-equal';
import { draftToAPIContent, type DraftModel } from '@/lib/admin/draft-model';
import type { CodeView } from '@/lib/admin/use-codes';

// contentOf —— the derived, canonical resume_content the current Puck doc would SAVE. Dirty state
// compares this against the last-saved content (recursive value compare), not the raw puck_data:
// Puck adds structural noise (ids/zones) on edit that never round-trips back to the untouched doc,
// so comparing puck_data would stay dirty forever after one keystroke. The derived content is
// normalized (fromPuckData drops that noise), so undoing an edit back to the saved value reads clean.
function contentOf(model: DraftModel, d: Data): unknown {
  return draftToAPIContent(deriveModel(model, d));
}

// useComposerEdits —— the editing state both composers share. persist writes the current model;
// saveNow persists and marks it saved (a rejected write keeps it dirty and rethrows).
export function useComposerEdits(model: DraftModel, persist: (m: DraftModel) => Promise<void>) {
  const router = useRouter();
  const [initial] = useState<Data>(() => puckInitialData(model));
  const latest = useRef<Data>(initial);
  const baseline = useRef<unknown>(draftToAPIContent(model)); // last-saved resume_content
  const [dirty, setDirty] = useState(false);
  const [discard, setDiscard] = useState(false);

  const onData = useCallback((d: Data) => {
    latest.current = d;
    setDirty(!jsonEqual(contentOf(model, d), baseline.current)); // value compare of the saved shape
  }, [model]);

  // Native guard for tab-close / refresh / hard navigation while there are unsaved edits.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent): void => { e.preventDefault(); e.returnValue = ''; };
    dirty && window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const markSaved = useCallback((data: Data): void => {
    baseline.current = contentOf(model, data); setDirty(false);
  }, [model]);
  const saveNow = useCallback(async (): Promise<void> => {
    const data = latest.current;
    await persist(deriveModel(model, data));
    markSaved(data);
  }, [model, persist, markSaved]);
  // Returns the save's promise, so SaveButton stays busy until it settles.
  const save = useCallback(() => saveNow().catch(() => undefined), [saveNow]);

  const leave = useCallback((): void => { router.push('/admin/drafts'); }, [router]);
  // Leaving with unsaved edits asks first (the discard modal); a clean editor leaves straight away.
  const back = (): void => (dirty ? setDiscard(true) : leave());
  return { initial, onData, dirty, save, saveNow, back, leave, discard, setDiscard };
}

export function PuckComposer({ model, context }: { model: DraftModel; context: DraftContext }) {
  const tJobs = useTranslations('adminJobs');
  const router = useRouter();
  const [run, sending] = useActionState();
  const code = useComposerCode();
  const edits = useComposerEdits(model, savePuckDraft);
  const [confirm, setConfirm] = useState(false);
  const [asMaster, setAsMaster] = useState(false);

  // The confirm stays open while the commit (PDF render + application) runs, its SEND pending; it
  // closes on success. A failure keeps it open, so the owner can send again.
  const send = (accept: readonly string[]): void => {
    // Default = auto-issue a fresh code (the confirm's promise); reuse an existing one only when the
    // owner picked it. mode 'existing' with an empty code is ErrCodeNotUsable (400).
    const choice = code.codeId === ''
      ? { mode: 'new' as const, codeId: '' }
      : { mode: 'existing' as const, codeId: code.codeId };
    void run(async () => {
      const committed = await commitDraft(model.id, choice, accept);
      setConfirm(false);
      router.push('/admin/drafts');
      return committed;
    }, { key: 'draft-commit', success: tJobs('drafts.committed') });
  };
  // Persist the current edit first, so the dialog checks (and the PDF freezes) what's on screen.
  const openConfirm = (): void => { void edits.saveNow().then(() => setConfirm(true)); };

  return (
    <div className="relative flex flex-col h-[calc(100vh-3.5rem)]" data-testid="puck-composer">
      <ComposerBar
        model={model} context={context} dirty={edits.dirty} onBack={edits.back} onSave={edits.save}
        onSend={openConfirm} onAsMaster={() => setAsMaster(true)} previewCode={code.selectedCodePlaintext}
        sending={sending} asMasterOpen={asMaster}
      />
      <AsMasterSlot
        open={asMaster} draftId={model.id} context={context} beforeSave={edits.saveNow}
        onClose={() => setAsMaster(false)}
      />
      <ComposerCanvas code={code} initial={edits.initial} onData={edits.onData} />
      {confirm && (
        <ConfirmSend
          model={model} code={code.selectedCode} sending={sending}
          onCancel={() => setConfirm(false)} onSend={send}
        />
      )}
      {edits.discard && (
        <DiscardModal
          onKeep={() => edits.setDiscard(false)}
          onDiscard={() => { edits.setDiscard(false); edits.leave(); }}
        />
      )}
    </div>
  );
}

// AsMasterSlot —— the "set as master" popover while it is open (mounted fresh each time).
function AsMasterSlot({ open, ...props }: { open: boolean } & React.ComponentProps<typeof SaveAsMasterPopover>) {
  return open ? <SaveAsMasterPopover {...props} /> : null;
}

// ComposerCanvas —— the Puck editor, wrapped in the code-selection context so the picker inside the
// Header component's field panel reads/writes the composer's chosen code (the QR is a Header element).
function ComposerCanvas({ code, initial, onData }: {
  code: ComposerCode; initial: Data; onData: (d: Data) => void;
}) {
  return (
    <ComposerCodeContext.Provider
      value={{
        activeCodes: code.activeCodes, codeId: code.codeId, setCodeId: code.setCodeId,
        codeQuery: code.picker.query, setCodeQuery: code.picker.setQuery,
        qrURL: code.qrURL, showPicker: true,
      }}
    >
      <div className="flex-1 min-h-0">
        <PuckResumeEditor initial={initial} onData={onData} />
      </div>
    </ComposerCodeContext.Provider>
  );
}

function ComposerBar({
  model, context, dirty, onBack, onSave, onSend, onAsMaster, previewCode, sending, asMasterOpen,
}: {
  model: DraftModel; context: DraftContext; dirty: boolean; onBack: () => void; onSave: () => Promise<void>;
  onSend: () => void; onAsMaster: () => void; previewCode: string; sending: boolean; asMasterOpen: boolean;
}) {
  const t = useTranslations('adminShell.composer');
  const tm = useTranslations('adminJobs.masters');
  return (
    <header className="flex flex-wrap items-center justify-between gap-3 px-4 py-2 border-b border-(--color-rule)">
      <button type="button" onClick={onBack} className="sm-hit inline-flex items-center mono text-meta tracking-[0.14em] uppercase text-(--color-muted) hover:text-(--color-ink) bg-transparent" data-testid="composer-back">
        <span className="sm-g-back">{t('backToDrafts')}</span>
      </button>
      <div className="flex flex-wrap items-center gap-3">
        <DraftContextLine context={context} />
        <a href={previewURL(model.id, Date.now(), previewCode)} target="_blank" rel="noreferrer" className="sm-hit inline-flex items-center mono text-meta tracking-[0.06em] text-(--color-muted) hover:text-(--color-ink)" data-testid="composer-preview">
          <span className="sm-g-out">{t('previewPdf')}</span>
        </a>
        <SaveButton dirty={dirty} onSave={onSave} />
        <button type="button" onClick={onAsMaster} aria-expanded={asMasterOpen} className="sm-btn sm-btn-outline sm-btn-sm sm-hit" data-testid="composer-save-as-master">
          <span className="sm-g-menu">{tm('saveAsMaster')}</span>
        </button>
        <button type="button" onClick={onSend} aria-busy={sending} className="sm-btn sm-btn-solid sm-btn-sm sm-hit sm-pending" data-testid="composer-send">
          {t('send')}
        </button>
      </div>
    </header>
  );
}

// DraftContextLine —— "based on: <master>" (when the draft came from one) and the hours it has left.
function DraftContextLine({ context }: { context: DraftContext }) {
  const t = useTranslations('adminJobs.drafts');
  return (
    <span className="mono text-meta text-(--color-muted) flex flex-wrap items-center gap-3">
      {context.basedOnName !== '' && <span data-testid="composer-based-on">{t('basedOn', { name: context.basedOnName })}</span>}
      {context.expiresAt !== '' && <span className="sm-pill">{t('hoursLeft', { count: hoursLeft(context.expiresAt, Date.now()) })}</span>}
    </span>
  );
}

// SaveButton —— Save, with the accent dot while there are unsaved edits. Shared with the master editor.
// Busy while the save runs (aria-busy + sm-pending); a repeat press is ignored.
export function SaveButton({ dirty, onSave }: { dirty: boolean; onSave: () => Promise<void> }) {
  const t = useTranslations('adminShell.composer');
  const pending = usePending();
  return (
    <button type="button" {...pending.props(onSave)} className="sm-btn sm-btn-outline sm-btn-sm sm-hit sm-pending inline-flex items-center gap-2" data-testid="puck-save" data-dirty={dirty}>
      {dirty ? <span className="w-1.5 h-1.5 rounded-full bg-(--color-accent)" aria-hidden="true" /> : null}
      {t('save')}
    </button>
  );
}

// DiscardModal —— leaving the composer with unsaved edits asks before dropping them. The one admin
// modal (ModalShell: native <dialog>, Esc keeps editing, focus held inside). (Tab-close / refresh
// is guarded natively by beforeunload above.)
export function DiscardModal({ onKeep, onDiscard }: { onKeep: () => void; onDiscard: () => void }) {
  const t = useTranslations('adminShell.composer');
  return (
    <ModalShell onClose={onKeep} title={t('discardTitle')} maxWidth={460} testId="discard-modal">
      <div className="px-6 py-6">
        <p className="sm-reading text-(--color-muted) text-small">{t('discardBody')}</p>
        <div className="flex flex-wrap items-center justify-end gap-3 mt-5">
          <button type="button" onClick={onKeep} className="sm-btn sm-btn-ghost sm-hit" data-testid="discard-keep">{t('keepEditing')}</button>
          <button type="button" onClick={onDiscard} className="sm-btn sm-btn-accent sm-hit" data-testid="discard-leave">{t('discardLeave')}</button>
        </div>
      </div>
    </ModalShell>
  );
}

// FindingsList —— what this draft changes against the master (roadmap 5.1.d): one confirm box each,
// master value beside draft value. Nothing to confirm says nothing.
function FindingsList({ check }: { check: DraftCheckHook }) {
  const t = useTranslations('adminShell.composer');
  const idBase = useId();
  // The label holds the finding's name only; the master/draft values sit outside it and the box
  // points at them with aria-describedby.
  return check.findings.length === 0 ? null : (
    <div className="mt-4">
      <div className="sm-smallcaps">{t('findingsHead')}</div>
      <ul className="mt-2 space-y-2">
        {check.findings.map((f, i) => (
          <li key={f.key} data-testid={`composer-finding-${f.key}`}>
            <label className="sm-hit flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox" checked={check.accepted.has(f.key)} onChange={() => check.toggle(f.key)}
                aria-describedby={`${idBase}-${i}`} className="mt-1"
              />
              <span className="mono text-meta text-(--color-muted)">{f.key}</span>
            </label>
            <span id={`${idBase}-${i}`} className="block pl-6 text-small">
              <span className="block text-(--color-faint)">{t('findingMaster', { value: f.master })}</span>
              <span className="block text-(--color-ink)">{t('findingDraft', { value: f.draft })}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// pressNote —— what a press that cannot send says, by whether the findings have loaded: not yet →
// "still loading…"; loaded but not every change ticked → "tick each change first".
function pressNote(check: DraftCheckHook): 'confirmEach' | 'stillLoading' {
  return check.loaded ? 'confirmEach' : 'stillLoading';
}

// SendBtn —— stays a button while the check runs: a press before the findings are in would send
// without them, so it says "still loading…" in the always-mounted status line instead. While the
// send is in flight it shows aria-busy + sm-pending and a repeat press is ignored.
function SendBtn({ check, sending, onSend }: {
  check: DraftCheckHook; sending: boolean; onSend: (accept: readonly string[]) => void;
}) {
  const t = useTranslations('adminShell.composer');
  const [early, setEarly] = useState(false);
  const statusId = useId();
  const press = () => sending || (check.ready ? onSend([...check.accepted]) : setEarly(true));
  return (
    <>
      {/* A reserved row of its own above the buttons (basis-full + sm-status-line): the line never moves them. */}
      <p id={statusId} role="status" className="basis-full order-first sm-status-line mono text-meta text-(--color-muted)">
        {early && !check.ready ? t(pressNote(check)) : null}
      </p>
      <button
        type="button" onClick={press} aria-describedby={statusId}
        aria-busy={sending} className="sm-btn sm-btn-accent sm-hit sm-pending" data-testid="composer-confirm-send"
      >
        {t('send')}
      </button>
    </>
  );
}

function ConfirmSend({
  model, code, sending, onCancel, onSend,
}: {
  model: DraftModel; code: CodeView | undefined; sending: boolean; onCancel: () => void;
  onSend: (accept: readonly string[]) => void;
}) {
  const t = useTranslations('adminShell.composer');
  const check = useDraftCheck(model.id);
  return (
    <ModalShell
      onClose={onCancel} kicker={t('freezeAndSend')} title={t('confirmTitle', { company: model.company })} maxWidth={640}
      footer={(close) => (
        <>
          <button type="button" onClick={close} className="sm-btn sm-btn-ghost sm-hit">{t('keepEditing')}</button>
          <SendBtn check={check} sending={sending} onSend={onSend} />
        </>
      )}
    >
      <div className="px-6 py-6">
        <p className="sm-reading text-(--color-muted) text-small">{t('confirmBody')}</p>
        <p className="mono text-meta text-(--color-muted) mt-3" data-testid="composer-confirm-code">
          {code ? `${code.label} · ${code.code}` : t('codeNone')}
        </p>
        <FindingsList check={check} />
      </div>
    </ModalShell>
  );
}
