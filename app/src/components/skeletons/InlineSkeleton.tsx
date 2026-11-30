// InlineSkeleton — a single-field placeholder (label + one line of value).
// Use it for small loading states like the admin sidebar pulse or the
// /admin/page handle row — not the heavier full-screen card-grid style.

import { useTranslations } from 'next-intl';

import { Skel } from '@/components/skeletons/Skel';

type Props = { width?: string };

export function InlineSkeleton({ width = 'w-32' }: Props) {
  // A span has no role, so a bare aria-label on it is not read: role="progressbar" (indeterminate,
  // no value) gives the name a home without a live region (MWG spinner: loading is not announced).
  // The words come from the admin's shared "loading…" line (as ListSkeleton's do).
  const t = useTranslations('adminShell.system');
  return (
    <span
      role="progressbar"
      aria-label={t('loading')}
      className="inline-flex items-baseline align-middle"
    >
      <Skel h="h-3" w={width} />
    </span>
  );
}
