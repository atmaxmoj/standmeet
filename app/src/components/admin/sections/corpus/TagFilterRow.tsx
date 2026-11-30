// TagFilterRow —— the row of tag chips at the top of the corpus admin.
//
// Split out of WikiSection to stay under max-lines. The tag row pulls tags for
// the **whole genre** (`useGenreTags`), not just the currently loaded page —
// the latter would leave tags that only exist outside that page without a chip
// at all, unclickable and undiscoverable (the second half of F-L-23).

'use client';

import { useTranslations } from 'next-intl';

import { Chip } from '@/components/admin/atoms/Chip';
import { LoadSlot } from '@/components/admin/ListPane';
import type { GenreTags } from '@/lib/admin/use-genre-tags';

interface TagRowProps {
  activeTag: string | null;
  setActiveTag: (t: string | null) => void;
}

// tags === null: no tags yet. While the first read runs the row holds its place (LoadSlot), so the
// view toggle and the list after it wait instead of being pushed down when the chips land; if that
// read failed, the slot says so and the rest comes back.
export function TagFilterRow({ tags, failed, ...rest }: TagRowProps & GenreTags) {
  return tags === null
    ? <LoadSlot pending={!failed} failed={failed} />
    : <TagChips tags={tags} {...rest} />;
}

function TagChips({ tags, activeTag, setActiveTag }: TagRowProps & { tags: readonly string[] }) {
  const msg = useTranslations('adminCorpus.wiki');
  const tn = useTranslations('adminCorpus.notes');
  // No tags: no row. A lone "all" chip under the tier row read as a second, empty filter.
  return tags.length === 0 ? <span /> : (
    <div className="sm-corpus-run" data-testid="wiki-tag-filter">
      <span className="mono text-meta tracking-[0.14em] uppercase text-(--color-muted)">{tn('tags')}</span>
      <Chip active={activeTag === null} onClick={() => setActiveTag(null)}>{msg('all')}</Chip>
      {tags.map((t) => (
        <Chip key={t} active={activeTag === t} onClick={() => setActiveTag(activeTag === t ? null : t)}>
          {t}
        </Chip>
      ))}
    </div>
  );
}
