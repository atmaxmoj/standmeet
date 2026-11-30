// CodeChangeControl — rotate a code's STRING (leak recovery), from the code card. Split out of
// CodeCard.tsx to keep that file under its line budget.
//
// Rotating a code is destructive to what's already out in the world, so it goes through a warning
// modal first (owner: "改的时候要有 modal warning … 你发出去的那些 resume、embed 等等就都会失效，你确定么").
// The id is unchanged, so embeds + past applications (keyed by id) survive; only the old literal
// string dies, and live sessions on the code are cleared.

'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';

import { FieldReason } from '@/components/admin/atoms/FieldReason';
import { ModalShell } from '@/components/admin/modals/ModalShell';
import { useFieldError } from '@/components/admin/sections/field-error';
import { useToast } from '@/lib/ui/toast';
import { useAction } from '@/lib/ui/use-action';
import { usePending } from '@/lib/ui/use-pending';
import { CODE_MUTATIONS, type CodeView } from '@/lib/admin/use-codes';

// ChangeCodeBtn — only for a live code; opens the warning modal.
export function ChangeCodeBtn({ code }: { code: CodeView }) {
  const t = useTranslations('adminAccess.codeChange');
  const [open, setOpen] = useState(false);
  return code.status === 'active' ? (
    <>
      <button
        type="button" data-testid={`code-change-${code.code}`} onClick={() => setOpen(true)}
        aria-label={t('openAria', { code: code.code })}
        className="sm-hit inline-flex items-center mono text-meta tracking-[0.14em] uppercase text-(--color-faint) hover:text-(--color-ink) hover:underline underline-offset-4"
      >
        {t('open')}
      </button>
      {open && <ChangeCodeModal code={code} onClose={() => setOpen(false)} />}
    </>
  ) : null;
}

// ChangeCodeModal — warns what a rotation breaks (already-sent résumé PDFs/QRs, shared ?code= links,
// live sessions) before confirming. The new string defaults to the current one; confirming rotates.
function ChangeCodeModal({ code, onClose }: { code: CodeView; onClose: () => void }) {
  const t = useTranslations('adminAccess');
  const tc = useTranslations('adminAccess.codeChange');
  const { rotateCode } = CODE_MUTATIONS;
  const run = useAction();
  const toast = useToast();
  // Starts empty: a field already holding the old code read as if the change were done.
  const [next, setNext] = useState('');
  // The change's own pending state: aria-busy + sm-pending while it runs; a second press is ignored.
  const pending = usePending();
  // A code that is already used is said under the field, which takes focus; the modal stays open.
  const codeErr = useFieldError('code', 'code-change-input', next);
  const confirm = () => {
    const v = next.trim();
    const rotate = codeErr.guard(async () => {
      await rotateCode(code.id, v);
      toast.success(t('codeCard.changeCodeDone', { code: v }));
      onClose();
    });
    return (v === '' || v === code.code) ? onClose() : run(rotate, { key: `rotate:${code.id}` });
  };
  return (
    // One name throughout: "change the code".
    // "keep" goes through the shell's guarded close (footer render prop), so a typed new code gets the
    // same "discard what you typed" warning as the header's close.
    <ModalShell
      onClose={onClose} title={tc('open')} maxWidth={460} testId="code-change-modal"
      footer={(close) => (
        <>
          <button type="button" onClick={close} className="sm-btn sm-btn-ghost" data-testid="code-change-cancel">{tc('keep')}</button>
          <button type="button" {...pending.props(confirm)} className="sm-pending sm-btn sm-btn-accent" data-testid="code-change-confirm">{tc('open')}</button>
        </>
      )}
    >
      <div className="px-6 py-6">
        <p className="font-serif text-small text-(--color-muted) m-0">
          {tc('body')}
        </p>
        <p className="mt-3 m-0 mono text-small text-(--color-muted)">{tc('now', { code: code.code })}</p>
        <label className="block mt-3">
          <span className="mono text-meta tracking-[0.14em] uppercase text-(--color-muted)">{tc('newLabel')}</span>
          {/* Named by the label it sits in; a second aria-label repeated the words. */}
          <input
            value={next} onChange={(e) => setNext(e.target.value)} data-testid="code-change-input"
            autoCapitalize="none" autoCorrect="off" spellCheck={false}
            placeholder={tc('placeholder')} className="sm-field-input sm-mono mt-1 w-full"
          />
        </label>
        <FieldReason id={codeErr.reasonId} text={codeErr.reason} />
      </div>
    </ModalShell>
  );
}
