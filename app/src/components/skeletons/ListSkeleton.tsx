// ListSkeleton — the "row-based list" loading state used by
// /admin/conversations and /admin/requests.
// Each row: dot (status) + title (visitor name) + subtext (time/code) +
// trailing meta.
// The row sits on the admin content grid's whole tracks (6 on a phone, 10 at lg) with the grid
// gutter, so each block starts on a column line: title 2, body 1 (5 at lg), three metas 1 each.

import { useTranslations } from 'next-intl';

import { Skel } from '@/components/skeletons/Skel';

type Props = { count?: number };

export function ListSkeleton({ count = 5 }: Props) {
  // The list's name in the visitor's language (W29), from the admin's shared "loading…" line.
  const t = useTranslations('adminShell.system');
  return (
    <ul aria-busy="true" aria-label={t('loading')}>
      {Array.from({ length: count }, (_, i) => (
        <li
          key={i}
          className="grid grid-cols-6 lg:grid-cols-10 gap-x-(--grid-gutter) py-3 border-b border-(--color-rule)/60 items-baseline"
        >
          <div className="col-span-2"><Skel h="h-3.5" w="w-32" /></div>
          <div className="col-span-1 lg:col-span-5 space-y-2">
            <Skel h="h-3" w="w-3/4" />
            <Skel h="h-2.5" w="w-1/3" />
          </div>
          <Skel h="h-3" w="w-12" />
          <Skel h="h-3" w="w-10" />
          <Skel h="h-3" w="w-6" />
        </li>
      ))}
    </ul>
  );
}
