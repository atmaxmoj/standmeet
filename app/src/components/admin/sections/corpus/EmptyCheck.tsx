// EmptyCheck —— the "write something first" check for a text box whose button stays enabled
// (MWG forms: do not disable a submit to block validation). A press on an empty box shows the
// reason beside it and moves focus into the box; typing hides the reason again.
//
// Focus moves in an effect, after the reason is rendered and named by aria-describedby, so the
// screen reader reads the reason when the box takes focus (MWG accessible-error-announcement).

'use client';

import { useTranslations } from 'next-intl';

export { useEmptyCheck } from '@/lib/admin/use-empty-check';

// className —— extra classes from the caller: a reason that sits above a control passes
// "block sm-status-line", so its line is reserved and the control never moves when it appears.
export function EmptyReason({ id, show, className = '' }: { id: string; show: boolean; className?: string }) {
  const t = useTranslations('adminCorpus.formCheck');
  // Always mounted (role="status"); only its text changes, so the reason is announced when it appears.
  return <span id={id} role="status" className={`mono text-meta text-(--color-accent) ${className}`}>{show ? t('bodyRequired') : ''}</span>;
}
