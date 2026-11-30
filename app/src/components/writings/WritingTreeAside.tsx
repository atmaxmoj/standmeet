// WritingTreeAside —— the essay tree in the reader shell's left rail. Reuses the generic LazyTree,
// wired to the writing data source (fetchWritingTree) + writing label (Link to /writings/<slug>,
// current entry highlighted, private entries shown italic and locked).
//
// The current essay comes from the URL, like the wiki tree's: the tree is mounted once in the
// /writings layout, so a prop from the page would make the layout change with every essay.

'use client';

import { useCallback } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { useCorpusHref } from '@/lib/corpus/use-corpus-href';
import { LazyTree } from '@/components/corpus/LazyTree';
import type { TreeNode } from '@/lib/corpus/tree';
import { fetchWritingTree } from '@/lib/api/public';

import styles from '@/components/writings/WritingTreeAside.module.css';

export function WritingTreeAside() {
  const t = useTranslations('writings.tree');
  const activeSlug = decodeURIComponent(usePathname() ?? '').replace(/^\/writings\/?/, '');
  const renderLabel = useCallback(
    (node: TreeNode) => <WritingLabel node={node} active={node.path === activeSlug} />,
    [activeSlug],
  );
  return (
    // The nav is named by its own visible head ("essays"), in the page's language.
    <nav className={styles['aside']} data-testid="writing-tree" aria-labelledby="writing-tree-head">
      <div id="writing-tree-head" className={styles['head']}>{t('head')}</div>
      <LazyTree load={fetchWritingTree} renderLabel={renderLabel} />
    </nav>
  );
}

// The current essay: marked for assistive tech (aria-current) and for tests (data-active).
const CURRENT_ATTRS: Record<string, { 'data-active'?: string; 'aria-current'?: 'page' }> = {
  true: { 'data-active': 'true', 'aria-current': 'page' },
  false: {},
};

function WritingLabel({ node, active }: { node: TreeNode; active: boolean }) {
  const href = useCorpusHref();
  const t = useTranslations('writings.tree');
  return (
    <Link
      href={href({ genre: 'writing', slug: node.path })}
      className={styles['link']}
      {...CURRENT_ATTRS[String(active)]}
      {...lockedAttrs(node.locked === true, `${node.title}, ${t('lockedSr')}`)}
      title={node.title}
    >
      {node.title}
      {node.locked ? <LockedMark /> : null}
    </Link>
  );
}

// A locked essay is told by words, not by faint italic alone: a visible "· code", and the link's
// accessible name carries the screen-reader phrase. The name is an aria-label, not an sr-only span,
// so no clipped invisible text box sits inside the link.
function lockedAttrs(locked: boolean, label: string): { 'data-locked'?: string; 'aria-label'?: string } {
  return locked ? { 'data-locked': 'true', 'aria-label': label } : {};
}

function LockedMark() {
  const t = useTranslations('writings.tree');
  return <span className="ml-1" aria-hidden="true">{t('lockedMark')}</span>;
}
