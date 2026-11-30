// LoadMore —— the foot of every paged admin list (docs/design/paging.md). A sentinel loads the
// next page when it scrolls into view; the button does the same for keyboard users and for when
// the observer never fires. Nothing renders once the last page is in.

'use client';

import { useTranslations } from 'next-intl';
import { useRef } from 'react';

import { resolveBtnClass } from '@/lib/admin/btn-styles';
import { useLoadMoreOnView } from '@/lib/state/create-paged-store';
import { usePending } from '@/lib/ui/use-pending';

export function LoadMore({ page, testid }: {
  page: { hasMore: boolean; loadingMore: boolean; loadMore: () => Promise<void> };
  testid: string;
}) {
  const t = useTranslations('adminShell.listPane');
  const ref = useRef<HTMLDivElement | null>(null);
  const { hasMore, loadingMore, loadMore } = page;
  useLoadMoreOnView(ref, page);
  // Pending, not disabled: aria-busy while a page loads, and a repeat press is ignored. The words stay
  // "load more"; sm-pending adds the aria-hidden "…".
  const pending = usePending(loadingMore);
  return hasMore ? (
    <div ref={ref} className="col-span-full mt-6 flex justify-start">
      <button
        type="button" data-testid={testid}
        {...pending.props(loadMore)} className={`sm-hit sm-pending ${resolveBtnClass()}`}
      >
        {t('loadMore')}
      </button>
    </div>
  ) : null;
}
