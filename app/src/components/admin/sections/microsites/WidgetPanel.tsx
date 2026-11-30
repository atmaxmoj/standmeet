// WidgetPanel — which SDK widgets this page can import. The builder vendors these; a gate pins the
// list to stay consistent with builder/vendor. Read-only reference (managing = importing them).

'use client';

import { useTranslations } from 'next-intl';

import { IMPORTABLE_MODULES, type ImportableModule } from '@/lib/admin/microsite-imports';

export function WidgetPanel() {
  const t = useTranslations('adminPages.microsites');
  return (
    <details className="mt-4" data-testid="microsite-imports">
      <summary className="sm-hit mono text-meta tracking-[0.14em] uppercase text-(--color-muted) cursor-pointer">
        <span className="sm-g-more">{t('importsSummary')}</span>
      </summary>
      <ul className="mt-2 space-y-2">
        {IMPORTABLE_MODULES.map((m) => <WidgetRow key={m.module} entry={m} />)}
      </ul>
    </details>
  );
}

function WidgetRow({ entry }: { entry: ImportableModule }) {
  return (
    <li className="font-serif text-meta text-(--color-muted)">
      <code className="mono text-meta text-(--color-ink)">{entry.module}</code>
      <span className="mono text-meta"> {entry.exports.join(' · ')}</span>
      <div className="text-meta">{entry.note}</div>
    </li>
  );
}
