// CorpusLazyTree —— the admin corpus tree, lazy per level. Renders each node's rich card
// (renderCard: excerpt / tags / edit·promote·delete) inside the shared LazyTree markup;
// a node fetches its children only when expanded (▸), so a big corpus never loads whole.
// Mutations bump the corpus epoch → open levels refetch, with the old rows kept on screen until
// the new ones replace them in place (use-admin-tree-layer): "loading" shows on the first load only,
// and the nodes keep their keys, so open branches, scroll and focus survive a mutation.
// Mirrors the public LazyTree but carries the full admin row (not a label-only TreeNode) and reuses
// its CSS module.

'use client';

import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';

import { useCorpusEpoch } from '@/lib/admin/corpus-tree-epoch';
import { LoadSlot } from '@/components/admin/ListPane';
import { useAdminTreeLayer, useAdminTreeLayerState } from '@/lib/admin/use-admin-tree-layer';

import styles from '@/components/corpus/LazyTree.module.css';

interface TreeRow {
  id: string;
  title?: string;
  has_children?: boolean;
}

// HiddenIDs —— rows the section has taken off the list (a delete waiting for its undo).
export interface HiddenIDs { has: (id: string) => boolean }
export const NONE_HIDDEN: HiddenIDs = new Set<string>();

// Common —— what every level (root + nested) needs. The root adds `testid` (LazyProps).
interface Common<T extends TreeRow> {
  load: (parentID: string) => Promise<T[]>;
  hidden: HiddenIDs;
  rowTestid: (row: T) => string;
  renderCard: (row: T, meta: { depth: number; hasChildren: boolean }) => ReactNode;
}

interface LazyProps<T extends TreeRow> extends Common<T> {
  testid: string;
  // heads —— column heads above the rows (the notes tree), inside the tree's root.
  heads?: ReactNode;
}

// The root (.sm-corpus-tree) is the `notes` size container (grid-corpus.css): the heads and the rows
// at every depth decide together, on its one width, whether their cells stack.
export function CorpusLazyTree<T extends TreeRow>({ load, hidden, testid, rowTestid, renderCard, heads }: LazyProps<T>) {
  const epoch = useCorpusEpoch();
  const { nodes: roots, failed } = useAdminTreeLayerState(load, '', true, epoch);
  return roots === null
    ? <RootPending failed={failed} testid={testid} />
    : (
      <div className="sm-corpus-tree">
        {heads}
        <ul className={styles['list']} data-testid={testid}>
          {visible(roots, hidden).map((n) => (
            <TreeNode key={n.id} node={n} depth={0} epoch={epoch}
              load={load} hidden={hidden} rowTestid={rowTestid} renderCard={renderCard} />
          ))}
        </ul>
      </div>
    );
}

// RootPending —— the root level before it has rows. Loading: "loading…" as the place-keeper (sm-hold,
// globals.css), so the note under the tree waits instead of being pushed down. Failed: the friendly
// "did not load" line in the same slot (LoadSlot), and the note comes back.
function RootPending({ failed, testid }: { failed: boolean; testid: string }) {
  const t = useTranslations('adminCorpus.common');
  // The slot's live region is mounted from the first render, so the failure is announced.
  return (
    <>
      <LoadSlot pending={false} failed={failed} />
      {failed ? null : <div className={`sm-hold ${styles['loading']}`} data-testid={testid}>{t('loading')}</div>}
    </>
  );
}

function visible<T extends TreeRow>(nodes: T[], hidden: HiddenIDs): T[] {
  return nodes.filter((n) => !hidden.has(n.id));
}

function TreeNode<T extends TreeRow>(
  { node, depth, epoch, ...common }:
  { node: T; depth: number; epoch: number } & Common<T>,
) {
  const [open, setOpen] = useState(false);
  const hasChildren = node.has_children ?? false;
  const children = useAdminTreeLayer(common.load, node.id, open, epoch);
  return (
    <li className={styles['item']} data-testid={common.rowTestid(node)}>
      {/* The row reserves one column and one gutter on its left and the toggle sits in that space
          (grid-corpus.css), so a root card starts on the next column line; a nested card starts
          further in by the list's indent, and only its first cell gives that up. */}
      <div className="sm-corpus-tree-row">
        <Toggle
          open={open} hasChildren={hasChildren} onToggle={() => setOpen((o) => !o)}
          rt={common.rowTestid(node)} name={node.title ?? node.id}
        />
        <div className="min-w-0">{common.renderCard(node, { depth, hasChildren })}</div>
      </div>
      <Subtree open={open} nodes={children} depth={depth} epoch={epoch} {...common} />
    </li>
  );
}

function Subtree<T extends TreeRow>(
  { open, nodes, depth, epoch, ...common }:
  { open: boolean; nodes: T[] | null; depth: number; epoch: number } & Common<T>,
) {
  return open && nodes !== null ? (
    <ul className={styles['list']}>
      {visible(nodes, common.hidden).map((c) => (
        <TreeNode key={c.id} node={c} depth={depth + 1} epoch={epoch} {...common} />
      ))}
    </ul>
  ) : null;
}

// The toggle is named by its note alone ("Notes"); aria-expanded carries open/closed, so the name never
// changes with the state. sm-g-more draws ▸ / ▾ from aria-expanded.
function Toggle({
  open, hasChildren, onToggle, rt, name,
}: { open: boolean; hasChildren: boolean; onToggle: () => void; rt: string; name: string }) {
  return hasChildren ? (
    <button
      type="button" onClick={onToggle} aria-expanded={open}
      aria-label={name}
      className="sm-corpus-tree-toggle sm-g-more" data-testid={`tree-toggle-${rt}`}
    />
  ) : null;
}
