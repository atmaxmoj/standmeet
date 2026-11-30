// CrosslinkPicker —— `[[…]]` autocomplete dropdown, hosted in a tippy popup.
// Keyboard ↑↓ Enter are swallowed by the picker itself; other keys return
// false so Tiptap keeps processing them.

'use client';

import {
  forwardRef,
  useEffect,
  useId,
  useImperativeHandle,
  useState,
} from 'react';
import { useTranslations } from 'next-intl';
import type { Editor } from '@tiptap/core';

import { optionId, useActiveDescendant } from '@/components/writings/editor/ui/use-active-descendant';
import { handlePickerKey } from '@/lib/writings/crosslink-picker-keys';
import type { PostSlugEntry } from '@/lib/writings/post-slug-index';

export interface CrosslinkPickerRef {
  onKeyDown: (event: KeyboardEvent) => boolean;
}

interface Props {
  query: string;
  items: readonly PostSlugEntry[];
  command: (entry: PostSlugEntry) => void;
  editor: Editor;
}

export const CrosslinkPicker = forwardRef<CrosslinkPickerRef, Props>(function CrosslinkPicker(
  { query, items, command, editor }, ref,
) {
  const [selected, setSelected] = useState(0);
  useEffect(() => setSelected(0), [items]);
  useImperativeHandle(ref, () => ({
    onKeyDown: (e) => handlePickerKey(e, { items, selected, setSelected, command }),
  }));
  // A listbox the editor drives: focus stays in the editor, ↑↓ Enter come from its keys, and the
  // editor element names the picked row (aria-activedescendant).
  const listId = useId();
  useActiveDescendant(editor, listId, optionId(listId, selected, items.length));

  return (
    <div
      data-testid="crosslink-picker"
      className="sm-crosslink-picker"
    >
      <Header id={`${listId}-label`} query={query} />
      <Body listId={listId} items={items} selected={selected} onPick={command} onHover={setSelected} />
      <Footer />
    </div>
  );
});

function Body({
  listId, items, selected, onPick, onHover,
}: {
  listId: string;
  items: readonly PostSlugEntry[];
  selected: number;
  onPick: (e: PostSlugEntry) => void;
  onHover: (i: number) => void;
}) {
  return items.length === 0 ? <EmptyHint /> : (
    <List listId={listId} items={items} selected={selected} onPick={onPick} onHover={onHover} />
  );
}

// The visible header names the listbox (aria-labelledby), so the name is not typed twice.
function Header({ id, query }: { id: string; query: string }) {
  const t = useTranslations('writings.editor');
  return (
    <div id={id} className="sm-smallcaps px-4 pt-2 pb-1">
      {t('crosslink')}
      <span className="text-(--color-faint) ml-2">[[{query}]]</span>
    </div>
  );
}

function EmptyHint() {
  const t = useTranslations('writings.editor');
  return (
    <div className="px-4 py-2 mono text-meta text-(--color-faint)">
      {t('crosslinkNoMatch')}
    </div>
  );
}

function List({
  listId, items, selected, onPick, onHover,
}: {
  listId: string;
  items: readonly PostSlugEntry[];
  selected: number;
  onPick: (e: PostSlugEntry) => void;
  onHover: (i: number) => void;
}) {
  return (
    <ul role="listbox" id={listId} aria-labelledby={`${listId}-label`} className="py-1">
      {items.map((e, i) => (
        <Row
          key={e.slug} id={`${listId}-${i}`} entry={e}
          active={i === selected}
          onPick={() => onPick(e)}
          onHover={() => onHover(i)}
        />
      ))}
    </ul>
  );
}

function Row({
  id, entry, active, onPick, onHover,
}: {
  id: string;
  entry: PostSlugEntry;
  active: boolean;
  onPick: () => void;
  onHover: () => void;
}) {
  return (
    <li role="presentation">
      <button
        type="button" id={id} role="option" aria-selected={active} tabIndex={-1}
        onClick={onPick} onMouseEnter={onHover}
        data-testid={`crosslink-item-${entry.slug}`}
        className={`sm-hit sm-crosslink-row ${active ? 'is-active' : ''}`}
      >
        <span className="sm-crosslink-row-mark">[[</span>
        <span className="sm-crosslink-row-title">{entry.title}</span>
        <span className="sm-crosslink-row-slug">{entry.slug}</span>
      </button>
    </li>
  );
}

function Footer() {
  const t = useTranslations('writings.editor');
  return (
    <div className="px-4 py-2 border-t border-(--color-rule) flex items-baseline justify-between">
      <span className="mono text-meta text-(--color-faint) tracking-[0.04em]">
        {t('crosslinkHint')}
      </span>
    </div>
  );
}
