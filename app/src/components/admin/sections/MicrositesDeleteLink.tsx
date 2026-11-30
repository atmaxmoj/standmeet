// MicrositesDeleteLink — the "delete" action on a microsite row / the homepage card.
//
// A normal page goes to the trash (its builds and store are kept for 90 days), so it deletes at
// once and the toast offers "restore" — asking first would be a question with a safety net under
// it. The reserved homepage is different: "delete" can't hard-remove the singleton served at `/`;
// it unpublishes it (clears live) so `/` reverts to the built-in DefaultHome, keeping the draft.
// That changes what every visitor sees at the site root and has no restore, so it still asks first
// (DeletePageModal). Extracted to its own file to keep MicrositesSection under the line cap.

'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';

import { DeletePageModal } from '@/components/admin/modals/DeletePageModal';
import { useMicrosites } from '@/lib/admin/use-microsites';
import { useMicrositesTrash } from '@/lib/admin/use-trash';
import { usePendingRun } from '@/lib/ui/danger-action';
import { useFocusAfterRemove } from '@/lib/ui/focus-after-remove';
import { useToast } from '@/lib/ui/toast';
import { useAction } from '@/lib/ui/use-action';
import { useReportError } from '@/lib/ui/use-report-error';

const BTN = 'sm-hit inline-flex items-center mono text-meta tracking-[0.14em] uppercase text-(--color-muted) hover:text-(--color-accent)';

export function DeleteLink({ id, slug, isHome }: { id: string; slug: string; isHome: boolean }) {
  return isHome ? <HomeRevert slug={slug} /> : <TrashPage id={id} slug={slug} />;
}

// TrashPage —— delete now, restore from the toast.
function TrashPage({ id, slug }: { id: string; slug: string }) {
  const t = useTranslations('adminPages.microsites');
  const { removePage } = useMicrosites();
  const trash = useMicrositesTrash();
  const toast = useToast();
  const report = useReportError();
  const run = useAction();
  // A second press while the delete runs is ignored; aria-busy + sm-pending show it is running.
  const pending = usePendingRun();
  // The row leaves on success: focus goes to the next page's delete, never <body>.
  const away = useFocusAfterRemove();
  const restore = () => void run(() => trash.restore(id), { key: `microsite-restore:${id}`, success: t('restored', { slug }) });
  const trashNow = () => pending.run(() => { away.arm(); return removePage(slug).then(
    () => toast.success(t('trashed', { slug }), { label: t('restore'), onClick: restore }),
    report,
  ); });
  return (
    <button
      type="button" ref={away.ref} data-remove="" data-testid={`microsite-delete-${slug}`}
      aria-label={`${t('delete')}: ${t('slugPath', { slug })}`} aria-busy={pending.busy}
      className={`sm-pending ${BTN}`} onClick={trashNow}
    >
      {t('delete')}
    </button>
  );
}

// HomeRevert —— the homepage's "delete": asks first, then reverts `/` to the default.
function HomeRevert({ slug }: { slug: string }) {
  const t = useTranslations('adminPages.microsites');
  const { unpublish } = useMicrosites();
  const run = useAction();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const confirm = () => void run(
    async () => {
      setBusy(true);
      try {
        await unpublish(slug);
        setOpen(false);
      } finally {
        setBusy(false);
      }
    },
    { key: `home-revert:${slug}`, success: t('homeReverted') },
  );
  return (
    <>
      <button type="button" data-testid={`microsite-delete-${slug}`} className={BTN} onClick={() => setOpen(true)}>
        {t('delete')}
      </button>
      {open && (
        <DeletePageModal
          slug={slug} isHome busy={busy}
          onCancel={() => setOpen(false)} onConfirm={confirm}
        />
      )}
    </>
  );
}
