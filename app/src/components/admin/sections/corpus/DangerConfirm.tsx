// DangerConfirm —— the one "are you sure?" for an action that cannot be undone (a revoke, a
// permanent delete). A delete that goes to the trash does not ask: it offers the restore in a
// toast instead (useTrashUndo, lib/ui/danger-action.ts).
//
// The caller renders it while a target is pending and drops it on cancel or after the action.
// The confirm button is the screen's one accent: it is the destructive commitment.

'use client';

import { useTranslations } from 'next-intl';
import { ModalShell } from '@/components/admin/modals/ModalShell';
import { usePendingRun } from '@/lib/ui/danger-action';

interface Props {
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm: () => Promise<unknown> | void;
  onCancel: () => void;
  testId: string;
}

export function DangerConfirm({ title, body, confirmLabel, onConfirm, onCancel, testId }: Props) {
  const t = useTranslations('adminCorpus.common');
  // The confirm stays a button while it runs: aria-busy + sm-pending, and a second press is ignored.
  const pending = usePendingRun();
  const confirm = () => pending.run(() => Promise.resolve(onConfirm()).then(() => undefined));
  return (
    <ModalShell onClose={onCancel} title={title} maxWidth={460} testId={testId}>
      <div className="px-6 py-6">
        <p className="font-serif text-body text-(--color-muted) mb-6">{body}</p>
        <div className="flex flex-wrap justify-end gap-6 items-center">
          <button type="button" onClick={onCancel} data-testid={`${testId}-cancel`} className="sm-btn sm-btn-ghost">
            {t('cancel')}
          </button>
          <button type="button" onClick={confirm} aria-busy={pending.busy} data-testid={`${testId}-confirm`} className="sm-btn sm-btn-accent sm-pending">
            {confirmLabel}
          </button>
        </div>
      </div>
    </ModalShell>
  );
}
