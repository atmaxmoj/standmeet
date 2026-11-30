// CorpusSearchRow —— the search box row in the corpus admin.
//
// The status line next to it isn't decoration: the grid underneath can hold
// **two different sets** — "this page + tag filter" or "matches across the
// whole corpus". The two look identical, yet their completeness is entirely
// different (the former is partial, the latter is everything). If the screen
// doesn't say which one it is, the owner will read "not on this page" as "not
// in my corpus" — which is exactly the problem this search is meant to fix
// (F-L-39/40).

'use client';

import { useTranslations } from 'next-intl';

import { PickerSearchField } from '@/components/admin/PickerSearchField';
import { searchMessageKey, type CorpusSearchHook } from '@/lib/admin/use-corpus-search';

export function CorpusSearchRow({ hook }: { hook: CorpusSearchHook }) {
  const t = useTranslations('adminCorpus.search');
  // P-search: the one shared search shape ("find" kicker + input).
  return (
    <div className="mb-4">
      <PickerSearchField
        value={hook.query} onChange={hook.setQuery}
        placeholder={t('placeholder')} testid="corpus-search-input"
      />
      <SearchState hook={hook} />
    </div>
  );
}

// Which message to show is derived by `searchMessageKey` (that's the hook
// layer's job); this component only renders it.
function SearchState({ hook }: { hook: CorpusSearchHook }) {
  const t = useTranslations('adminCorpus.search');
  const { key, values } = searchMessageKey(hook);
  const tone = hook.active ? 'mono text-meta text-(--color-muted)' : 'mono text-meta text-(--color-faint)';
  // A search that found nothing uses the one no-match line, like every other search.
  const cls = key === 'none' ? 'sm-no-match' : tone;
  return (
    <p className={`${cls} mt-2`} data-testid="corpus-search-state">
      {t(key, values)}
    </p>
  );
}
