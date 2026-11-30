// CorpusTreeGrid —— shared body for every corpus genre. Given a view mode it renders either
// the lazy hierarchy (CorpusLazyTree: fetches one level per expanded node, never the whole
// corpus) or the flat 2-col card wall (VirtualCardGrid over the section's paged list),
// delegating each card to the caller's renderCard.

'use client';

import type { ReactNode } from 'react';

import { CorpusLazyTree, NONE_HIDDEN, type HiddenIDs } from '@/components/admin/sections/corpus/CorpusLazyTree';
import { VirtualCardGrid } from '@/components/admin/sections/corpus/VirtualCardGrid';
import type { GridMore } from '@/lib/admin/corpus-listing';
import type { CorpusView } from '@/lib/admin/corpus-view';

interface RowRef {
  id: string;
  parent_id?: string | null;
  has_children?: boolean;
}

type CardMeta = { depth: number; hasChildren: boolean };

interface Props<T extends RowRef> {
  view: CorpusView;
  // rows + more —— the grid's rows and how to get the next page (a section's paged list, or
  // search hits with nothing more to load).
  rows: readonly T[];
  // hidden —— ids the section has taken off the list (a delete waiting for its undo). The grid gets
  // `rows` already filtered; the tree fetches its own levels, so it filters by these ids itself.
  hidden?: HiddenIDs;
  more: GridMore;
  testid: string;
  rowTestid: (row: T) => string;
  loadChildren: (parentID: string) => Promise<T[]>;
  renderCard: (row: T, meta: CardMeta) => ReactNode;
  // treeHeads —— column heads drawn above the rows in the tree only (the card wall names each cell
  // on its card).
  treeHeads?: ReactNode;
}

export function CorpusTreeGrid<T extends RowRef>(props: Props<T>) {
  return props.view === 'tree' ? (
    <CorpusLazyTree
      load={props.loadChildren} testid={props.testid} hidden={props.hidden ?? NONE_HIDDEN}
      rowTestid={props.rowTestid} renderCard={props.renderCard} heads={props.treeHeads}
    />
  ) : (
    <VirtualCardGrid
      rows={props.rows} more={props.more}
      testid={props.testid} rowTestid={props.rowTestid} renderCard={props.renderCard}
    />
  );
}
