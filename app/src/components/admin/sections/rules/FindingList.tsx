// FindingList —— what a check found, one line per finding: where, which rule, the text that was
// found, and the rule's instruction. The same lines for "try a text" and for the audit.

'use client';

import { useTranslations } from 'next-intl';

import type { Finding } from '@/lib/admin/use-writing-rules';

export function FindingList({ findings, testid }: { findings: readonly Finding[]; testid: string }) {
  return (
    <ul className="sg-panel sg-list" data-testid={testid}>
      {findings.map((f, i) => <FindingLine key={`${f.rule}:${f.line}:${i}`} finding={f} />)}
    </ul>
  );
}

function FindingLine({ finding: f }: { finding: Finding }) {
  const t = useTranslations('adminCorpus.rules.finding');
  // A finding about a whole scope (a title, a missing phrase) has no line: it names the scope.
  const place = f.line > 0 ? t('line', { n: f.line }) : f.scope;
  return (
    <li className="sg-row sg-rule" data-row="rule-finding" data-rule={f.rule} data-level={f.level}>
      <span className="sg-2 mono text-meta text-(--color-muted)">{place}</span>
      <span className="sg-3 mono text-small text-(--color-ink) break-all">{f.rule}</span>
      <span className="sg-5 flex flex-col gap-1">
        <span className="mono text-small text-(--color-accent) break-all">{f.found}</span>
        <span className="font-serif text-small text-(--color-ink)">{f.message}</span>
      </span>
    </li>
  );
}
