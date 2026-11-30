// WhatsBehind — 3 lines explaining what's actually behind this page. Per the
// design mockup's intent: tell the visitor plainly that this isn't a
// résumé / chatbot demo, it's a conversation the owner personally reviews the
// transcript of.

import { useTranslations } from 'next-intl';

interface BehindRow {
  kicker: string;
  label: string;
  body: string;
}

// useRows — the three lines of copy come from the message catalog. Each key is
// written out explicitly (not assembled via template strings), so grep can find
// them, and a scan can still find them when a second language is added later.
function useRows(handle: string): BehindRow[] {
  const t = useTranslations('gate.whatsBehind');
  return [
    { kicker: '01', label: t('chatLabel'), body: t('chatBody', { handle }) },
    { kicker: '02', label: t('sliceLabel'), body: t('sliceBody') },
    { kicker: '03', label: t('recordLabel'), body: t('recordBody', { handle }) },
  ];
}

export function WhatsBehind({ handle }: { handle: string }) {
  const rows = useRows(handle);
  return (
    <ol className="mt-12 space-y-6 list-none p-0">
      {rows.map((r) => <Row key={r.kicker} row={r} />)}
    </ol>
  );
}

function Row({ row }: { row: BehindRow }) {
  return (
    <li className="grid grid-cols-1 md:grid-cols-10 gap-x-(--grid-gutter) gap-y-1">
      <span className="md:col-span-1 mono text-meta tracking-[0.16em] text-(--color-faint) tabular-nums">
        {row.kicker}
      </span>
      <div className="md:col-span-2 mono text-meta tracking-[0.2em] uppercase text-(--color-ink)">
        {row.label}
      </div>
      <p className="md:col-span-7 font-serif text-body text-(--color-muted)">{row.body}</p>
    </li>
  );
}
