// RuleAudit —— the stored entries that break the rules as they are now. A rule added today does not
// refuse an entry stored before it; this is where the owner sees that debt. The list is read on
// demand: each read checks one page of a surface's entries against the current rules.

'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';

import { FindingList } from '@/components/admin/sections/rules/FindingList';
import { Choice } from '@/components/admin/sections/rules/RuleFields';
import { fetchAudit, type AuditEntry } from '@/lib/admin/use-writing-rules';
import { AUDIT_SURFACES } from '@/lib/admin/writing-rule-draft';
import { useActionState } from '@/lib/ui/use-action';
import { usePending } from '@/lib/ui/use-pending';

export function RuleAudit() {
  const t = useTranslations('adminCorpus.rules.audit');
  const [surface, setSurface] = useState<string>('wiki');
  const [entries, setEntries] = useState<AuditEntry[] | null>(null);
  const [run, busy] = useActionState();
  const reading = usePending(busy);
  const read = () => void run(() => fetchAudit(surface).then(setEntries), { key: 'writing-rules-audit' });
  return (
    <div className="sg-panel" data-testid="writing-rules-audit">
      <p className="sg-prose">{t('intro')}</p>
      <Choice label={t('surface')} testid="writing-rules-audit-surface" value={surface} values={AUDIT_SURFACES} onPick={setSurface} />
      <div className="sg-row is-center">
        <span className="sg-label" />
        <span className="sg-ctl">
          <button type="button" data-testid="writing-rules-audit-run" className="sm-pending sm-btn sm-btn-outline sm-btn-sm" {...reading.props(read)}>
            {t('run')}
          </button>
        </span>
      </div>
      <AuditEntries entries={entries} />
    </div>
  );
}

function AuditEntries({ entries }: { entries: AuditEntry[] | null }) {
  const t = useTranslations('adminCorpus.rules.audit');
  return entries === null ? null : (
    <ul className="sg-panel sg-list" data-testid="writing-rules-audit-list">
      {entries.length === 0 && <li className="mono text-meta text-(--color-muted)">{t('clean')}</li>}
      {entries.map((e) => (
        <li key={e.id} className="sg-panel sg-rule" data-row="rule-audit-entry">
          <span className="font-serif text-body text-(--color-ink)">{e.title}</span>
          <FindingList findings={e.findings} testid={`writing-rules-audit-findings-${e.id}`} />
        </li>
      ))}
    </ul>
  );
}
