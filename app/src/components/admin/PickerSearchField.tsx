// PickerSearchField —— the search box inside every picker (codes, roles, assets). A picker offers
// the first page of its list; typing narrows on the server (docs/design/paging.md, *Pickers*), so a
// row on "page 7" is one search away instead of unreachable.
//
// One row (P-picker): a short mono "find" kicker on the left, the input beside it — the same shape
// as "KIND OF FILE [select]". The picker's group already has its own kicker, so this one stays short
// and never stacks a second heading above the box. `placeholder` is the hint inside the box; the
// kicker, not the placeholder, names it (a placeholder disappears on the first keystroke).

'use client';

import { useId } from 'react';

import { useTranslations } from 'next-intl';

export function PickerSearchField({ value, onChange, placeholder, testid }: {
  value: string; onChange: (q: string) => void; placeholder: string; testid: string;
}) {
  const t = useTranslations('adminShell.picker');
  const id = useId();
  return (
    <div className="flex items-baseline gap-2 mb-2">
      <label htmlFor={id} className="mono text-meta tracking-[0.14em] uppercase text-(--color-muted) shrink-0">
        {t('find')}
      </label>
      <input
        id={id} type="search" value={value} onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder} data-testid={testid} className="sm-field-input flex-1 min-w-0"
        // The query is matched against names and codes as typed: the phone must not change it.
        autoCapitalize="none" autoCorrect="off" spellCheck={false}
      />
    </div>
  );
}
