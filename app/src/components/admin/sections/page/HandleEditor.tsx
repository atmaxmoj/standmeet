// HandleEditor — the "URL handle" row in /admin/page's site block.
// Shows the current handle + a change button by default; clicking opens an
// inline input + hint + save/cancel. On successful save, onChanged lets the
// parent update the local handle; the old handle still auto-resolves via the
// backend's handle_aliases.

'use client';

import { useEffect, useState, type Ref } from 'react';

import { useTranslations } from 'next-intl';

import { useReturnFocus } from '@/components/admin/atoms/ConfirmDelete';

import {
  useHandle, sanitizeHandle, handleHint, canSaveHandle, commitHandle,
  type HandleHook,
} from '@/lib/admin/use-handle';
import { useToast } from '@/lib/ui/toast';
import { focusField } from '@/components/admin/sections/focus-field';
import { usePending } from '@/lib/ui/use-pending';

type Props = { current: string; onChanged: (h: string) => void };

export function HandleEditor({ current, onChanged }: Props) {
  const [editing, setEditing] = useState(false);
  // Closing the editor (save or cancel) unmounts the focused control: focus returns to "change".
  const trigger = useReturnFocus(editing);
  return editing
    ? <EditingRow current={current} onChanged={onChanged} onClose={() => setEditing(false)} />
    : <DisplayRow current={current} onEdit={() => setEditing(true)} triggerRef={trigger} />;
}

type DisplayProps = { current: string; onEdit: () => void; triggerRef: Ref<HTMLButtonElement> };

function DisplayRow({ current, onEdit, triggerRef }: DisplayProps) {
  const t = useTranslations('adminPages.handle');
  return (
    <div className="flex items-baseline gap-3 flex-wrap" data-testid="handle-display">
      <span id={LABEL_ID} className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted)">
        {t('label')}
      </span>
      <span className="font-serif text-(--color-ink) text-lead font-medium tracking-[-0.005em]">
        @<span className="text-(--color-ink)">{current}</span>
      </span>
      <ChangeBtn onClick={onEdit} triggerRef={triggerRef} />
    </div>
  );
}

// The row's own label follows "change" in the name ("change URL handle"), so it never reads as one
// of several identical "change" buttons on the page.
const LABEL_ID = 'handle-label';
const CHANGE_ID = 'handle-change';

function ChangeBtn({ onClick, triggerRef }: { onClick: () => void; triggerRef: Ref<HTMLButtonElement> }) {
  const t = useTranslations('adminPages.handle');
  return (
    <button
      type="button"
      ref={triggerRef}
      id={CHANGE_ID}
      aria-labelledby={`${CHANGE_ID} ${LABEL_ID}`}
      onClick={onClick}
      data-testid="handle-change-btn"
      className="sm-hit inline-flex items-center ml-auto mono text-meta tracking-[0.16em] uppercase text-(--color-muted) hover:text-(--color-ink) hover:underline underline-offset-4"
    >
      {t('change')}
    </button>
  );
}

function EditingRow({
  current, onChanged, onClose,
}: { current: string; onChanged: (h: string) => void; onClose: () => void }) {
  const t = useTranslations('adminPages.handle');
  const [raw, setRaw] = useState(current);
  const handle = useHandle();
  const sanitized = sanitizeHandle(raw);
  // A failed save is said once, in the line under the field (no toast as well).
  // A handle that is already taken: the reason is in the line under the field; mark the field,
  // point it at that line and put focus back in it.
  useEffect(() => {
    handle.refused > 0 && focusField('handle-input', HANDLE_REASON_ID);
  }, [handle.refused]);
  // The display row's label stays on screen while editing, and names the field (htmlFor).
  return (
    <div className="space-y-2" data-testid="handle-editor">
      <label id={LABEL_ID} htmlFor="handle-input-field" className="block mono text-meta tracking-[0.18em] uppercase text-(--color-muted)">
        {t('label')}
      </label>
      <div className="flex items-baseline gap-2 border-b border-(--color-muted) pb-1">
        <span aria-hidden="true" className="mono text-(--color-faint)">@</span>
        <input
          id="handle-input-field"
          type="text"
          autoCapitalize="none" autoCorrect="off"
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          autoFocus
          spellCheck={false}
          autoComplete="off"
          data-testid="handle-input"
          aria-invalid={false}
          className="flex-1 min-w-0 bg-transparent py-2 font-serif text-lead font-medium tracking-[-0.005em]"
        />
        <CancelBtn onClick={onClose} />
      </div>
      <EditFootRow
        current={current} sanitized={sanitized} hook={handle}
        onChanged={onChanged} onClose={onClose}
      />
    </div>
  );
}

// Cancel stays enabled while a save runs: closing the row does not stop the save, and a disabled
// control with no stated reason leaves the owner guessing.
function CancelBtn({ onClick }: { onClick: () => void }) {
  const t = useTranslations('adminPages.handle');
  return (
    <button
      type="button"
      onClick={onClick}
      // Named with the field ("cancel handle"): the page editor has more than one cancel.
      id="handle-cancel" aria-labelledby={`handle-cancel ${LABEL_ID}`}
      className="sm-hit inline-flex items-center mono text-meta tracking-[0.12em] text-(--color-faint) hover:text-(--color-ink) hover:underline underline-offset-4"
    >
      {t('cancel')}
    </button>
  );
}

function EditFootRow({
  current, sanitized, hook, onChanged, onClose,
}: {
  current: string;
  sanitized: string;
  hook: HandleHook;
  onChanged: (h: string) => void;
  onClose: () => void;
}) {
  return (
    <div className="mono text-meta tracking-[0.04em] flex items-baseline justify-between gap-3 flex-wrap">
      <HintLine sanitized={sanitized} current={current} error={hook.error} onField={hook.errorOnField} />
      <SaveBtn
        sanitized={sanitized} current={current} hook={hook}
        onChanged={onChanged} onClose={onClose}
      />
    </div>
  );
}

function HintLine({
  sanitized, current, error, onField,
}: { sanitized: string; current: string; error: string | null; onField: boolean }) {
  const t = useTranslations('adminShell');
  const hint = handleHint(sanitized, current);
  // The wrapper and the error line are always mounted, so a failed save can list the wrapper in the
  // field's aria-describedby.
  return (
    <span id={HANDLE_REASON_ID}>
      <span data-testid="handle-error"><ErrorSlots said={error} onField={onField} /></span>
      {error ? null : <span className={hint.cls} data-testid="handle-hint">{t(hint.key, hint.values)}</span>}
    </span>
  );
}

// ErrorSlots —— a refused handle moves focus into the field, which reads the wrapper through
// describedby: that error sits in the non-live slot. Any other failure moves no focus: it sits in
// the always-mounted live slot. Either way it is read once.
function ErrorSlots({ said, onField }: { said: string | null; onField: boolean }) {
  return (
    <>
      <span className="text-(--color-accent)">{onField ? said : null}</span>
      <span role="status" className="text-(--color-accent)">{onField ? null : said}</span>
    </>
  );
}

// HANDLE_REASON_ID —— the hint line that says why a save did nothing.
const HANDLE_REASON_ID = 'handle-reason';

function SaveBtn({
  sanitized, current, hook, onChanged, onClose,
}: {
  sanitized: string;
  current: string;
  hook: HandleHook;
  onChanged: (h: string) => void;
  onClose: () => void;
}) {
  const t = useTranslations('adminPages.handle');
  // Save stays pressable (MWG forms): a handle the hint line rejects puts focus back in the field;
  // only a save in flight disables it.
  const ready = canSaveHandle(sanitized, current, false);
  const toast = useToast();
  const onSuccess = (h: string) => toast.success(t('updated', { handle: h }));
  const save = () => void commitHandle(sanitized, hook, onChanged, onClose, onSuccess);
  // Pending while the save runs (aria-busy + sm-pending's "…", a repeat press ignored); the name
  // stays "save".
  const pending = usePending(hook.pending);
  return (
    <button
      type="button"
      {...pending.props(ready ? save : () => focusField('handle-input', HANDLE_REASON_ID))}
      data-testid="handle-save-btn"
      id="handle-save" aria-labelledby={`handle-save ${LABEL_ID}`}
      className="sm-hit sm-pending sm-btn sm-btn-solid sm-btn-sm"
    >
      {t('save')}
    </button>
  );
}
