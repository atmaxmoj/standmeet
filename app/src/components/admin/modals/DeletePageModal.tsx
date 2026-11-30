// DeletePageModal — confirm before reverting the reserved homepage. "Delete" on the home singleton
// can't hard-remove it: it reverts / to the built-in default, which changes what every visitor sees
// and has no restore, so it asks first. A normal page needs no dialog: it goes to the trash at once
// and the toast offers restore (MicrositesDeleteLink).

'use client';

import { useTranslations } from 'next-intl';

import { ModalShell } from '@/components/admin/modals/ModalShell';
import { usePending } from '@/lib/ui/use-pending';

interface Props {
  // slug / isHome —— kept so the caller compiles; only the homepage reaches this dialog.
  slug: string;
  isHome: boolean;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function DeletePageModal({ busy, onCancel, onConfirm }: Props) {
  const t = useTranslations('adminPages.microsites.deleteConfirm');
  const pending = usePending(busy);
  const foot = (
    <>
      <button
        type="button"
        data-testid="microsite-delete-cancel"
        onClick={onCancel}
        className="sm-hit inline-flex items-center mono text-meta tracking-[0.14em] uppercase text-(--color-muted) hover:text-(--color-ink)"
      >
        {t('cancel')}
      </button>
      <button
        type="button"
        data-testid="microsite-delete-confirm"
        {...pending.props(onConfirm)}
        className="sm-pending sm-btn sm-btn-solid sm-btn-sm"
      >
        {t('homeConfirm')}
      </button>
    </>
  );
  return (
    <ModalShell onClose={onCancel} title={t('homeTitle')} maxWidth={460} footer={foot}>
      <div className="px-6 py-6">
        <p className="reading text-small text-(--color-muted)">{t('homeBody')}</p>
      </div>
    </ModalShell>
  );
}
