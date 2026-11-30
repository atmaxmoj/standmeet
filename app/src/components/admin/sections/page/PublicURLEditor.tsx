// PublicURLEditor — the "public URL" row in /admin/page's site block.
// owner.public_url is the canonical entry point for the instance deployment;
// QR / SEO canonical / the QR in the resume's top-right corner all use it.
// Filled once at claim time; edited from here after deploying to a new domain.
//
// Same shape as HandleEditor: shows the current value + a change button by
// default; clicking opens an inline input.

'use client';

import { useState, type Ref } from 'react';

import { useTranslations } from 'next-intl';

import { useReturnFocus } from '@/components/admin/atoms/ConfirmDelete';

import {
  usePublicURL, sanitizePublicURL, publicURLHint,
  canSavePublicURL, commitPublicURL,
  type PublicURLHook,
} from '@/lib/admin/use-public-url';
import { useToast } from '@/lib/ui/toast';
import { focusField } from '@/components/admin/sections/focus-field';
import { usePending } from '@/lib/ui/use-pending';

type Props = { current: string; onChanged: (u: string) => void };

export function PublicURLEditor({ current, onChanged }: Props) {
  const [editing, setEditing] = useState(false);
  // Closing the editor (save or cancel) unmounts the focused control: focus returns to "change".
  const trigger = useReturnFocus(editing);
  return editing
    ? <EditingRow current={current} onChanged={onChanged} onClose={() => setEditing(false)} />
    : <DisplayRow current={current} onEdit={() => setEditing(true)} triggerRef={trigger} />;
}

type DisplayProps = { current: string; onEdit: () => void; triggerRef: Ref<HTMLButtonElement> };

function DisplayRow({ current, onEdit, triggerRef }: DisplayProps) {
  const t = useTranslations('adminPages.publicUrl');
  return (
    <div className="flex items-baseline gap-3 flex-wrap" data-testid="public-url-display">
      <span id={LABEL_ID} className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted)">
        {t('label')}
      </span>
      <span className="font-serif text-(--color-ink) text-lead font-medium tracking-[-0.005em]">
        {current || <em className="text-(--color-faint)">{t('unset')}</em>}
      </span>
      <ChangeBtn onClick={onEdit} triggerRef={triggerRef} />
    </div>
  );
}

// The row's own label follows "change" in the name ("change public URL"), so it never reads as one
// of several identical "change" buttons on the page.
const LABEL_ID = 'public-url-label';
const CHANGE_ID = 'public-url-change';

function ChangeBtn({ onClick, triggerRef }: { onClick: () => void; triggerRef: Ref<HTMLButtonElement> }) {
  const t = useTranslations('adminPages.publicUrl');
  return (
    <button
      type="button"
      ref={triggerRef}
      id={CHANGE_ID}
      aria-labelledby={`${CHANGE_ID} ${LABEL_ID}`}
      onClick={onClick}
      data-testid="public-url-change-btn"
      className="sm-hit inline-flex items-center ml-auto mono text-meta tracking-[0.16em] uppercase text-(--color-muted) hover:text-(--color-ink) hover:underline underline-offset-4"
    >
      {t('change')}
    </button>
  );
}

function EditingRow({
  current, onChanged, onClose,
}: { current: string; onChanged: (u: string) => void; onClose: () => void }) {
  const t = useTranslations('adminPages.publicUrl');
  const [raw, setRaw] = useState(current);
  const hook = usePublicURL();
  const sanitized = sanitizePublicURL(raw);
  // A failed save is said once, in the live line under the field (no toast as well).
  // The display row's label stays on screen while editing, and names the field (htmlFor).
  return (
    <div className="space-y-2" data-testid="public-url-editor">
      <label id={LABEL_ID} htmlFor="public-url-input-field" className="block mono text-meta tracking-[0.18em] uppercase text-(--color-muted)">
        {t('label')}
      </label>
      <div className="flex items-baseline gap-2 border-b border-(--color-muted) pb-1">
        <input
          id="public-url-input-field"
          type="text"
          autoCapitalize="none" autoCorrect="off"
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          autoFocus
          spellCheck={false}
          autoComplete="off"
          placeholder={t('inputPlaceholder')}
          data-testid="public-url-input"
          aria-invalid={false}
          className="flex-1 min-w-0 bg-transparent py-2 font-serif text-lead font-medium tracking-[-0.005em]"
        />
        <CancelBtn onClick={onClose} />
      </div>
      <EditFootRow
        current={current} sanitized={sanitized} hook={hook}
        onChanged={onChanged} onClose={onClose}
      />
    </div>
  );
}

// Cancel stays enabled while a save runs: closing the row does not stop the save, and a disabled
// control with no stated reason leaves the owner guessing.
function CancelBtn({ onClick }: { onClick: () => void }) {
  const t = useTranslations('adminPages.publicUrl');
  return (
    <button
      type="button"
      onClick={onClick}
      // Named with the field ("cancel public address"): the page editor has more than one cancel.
      id="public-url-cancel" aria-labelledby={`public-url-cancel ${LABEL_ID}`}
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
  hook: PublicURLHook;
  onChanged: (u: string) => void;
  onClose: () => void;
}) {
  return (
    <div className="mono text-meta tracking-[0.04em] flex items-baseline justify-between gap-3 flex-wrap">
      <HintLine sanitized={sanitized} current={current} error={hook.error} />
      <SaveBtn
        sanitized={sanitized} current={current} hook={hook}
        onChanged={onChanged} onClose={onClose}
      />
    </div>
  );
}

function HintLine({
  sanitized, current, error,
}: { sanitized: string; current: string; error: string | null }) {
  const t = useTranslations('adminPages.publicUrl');
  const hint = publicURLHint(sanitized, current);
  // The error region is always mounted (role="status"), so a server error (which moves no focus) is
  // announced once when its text appears; the typing hint is not live, so it does not speak on every
  // keystroke. A press the hint rejects moves focus into the field, which reads the hint once.
  // The wrapper is always mounted, so a failed save can list it in the field's aria-describedby.
  return (
    <span id={PUBLIC_URL_REASON_ID}>
      <span role="status" className="text-(--color-accent)">
        {error && <span data-testid="public-url-error">{error}</span>}
      </span>
      {error ? null : <span className={hint.cls} data-testid="public-url-hint">{t(hint.key)}</span>}
    </span>
  );
}

// PUBLIC_URL_REASON_ID —— the hint line that says why a save did nothing.
const PUBLIC_URL_REASON_ID = 'public-url-reason';

function SaveBtn({
  sanitized, current, hook, onChanged, onClose,
}: {
  sanitized: string;
  current: string;
  hook: PublicURLHook;
  onChanged: (u: string) => void;
  onClose: () => void;
}) {
  const t = useTranslations('adminPages.publicUrl');
  // Save stays pressable (MWG forms): an address the hint line rejects puts focus back in the field;
  // only a save in flight disables it.
  const ready = canSavePublicURL(sanitized, current, false);
  const toast = useToast();
  const onSuccess = (u: string) => toast.success(t('updated', { url: u }));
  const save = () => void commitPublicURL(sanitized, hook, onChanged, onClose, onSuccess);
  // Pending while the save runs (aria-busy + sm-pending's "…", a repeat press ignored); the name
  // stays "save".
  const pending = usePending(hook.pending);
  return (
    <button
      type="button"
      {...pending.props(ready ? save : () => focusField('public-url-input', PUBLIC_URL_REASON_ID))}
      data-testid="public-url-save-btn"
      id="public-url-save" aria-labelledby={`public-url-save ${LABEL_ID}`}
      className="sm-hit sm-pending sm-btn sm-btn-solid sm-btn-sm"
    >
      {t('save')}
    </button>
  );
}
