// RuleTry —— "try a text": the owner pastes a title and a body, picks what it will be, and sees the
// findings a write would return. Nothing is stored and nothing is logged; it is the same check.

'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';

import { FindingList } from '@/components/admin/sections/rules/FindingList';
import { Choice, Field } from '@/components/admin/sections/rules/RuleFields';
import { checkText, type CheckResult, type TryInput } from '@/lib/admin/use-writing-rules';
import { SURFACES } from '@/lib/admin/writing-rule-draft';
import { useActionState } from '@/lib/ui/use-action';
import { usePending } from '@/lib/ui/use-pending';

const BLANK: TryInput = { surface: 'wiki', title: '', body: '' };

export function RuleTry() {
  const t = useTranslations('adminCorpus.rules.try');
  const [input, setInput] = useState<TryInput>(BLANK);
  const [result, setResult] = useState<CheckResult | null>(null);
  const [run, busy] = useActionState();
  const checking = usePending(busy);
  const put = (p: Partial<TryInput>) => setInput((i) => ({ ...i, ...p }));
  const check = () => void run(() => checkText(input).then(setResult), { key: 'writing-rules-try' });
  return (
    <div className="sg-panel" data-testid="writing-rules-try">
      <Choice label={t('surface')} testid="writing-rules-try-surface" value={input.surface} values={SURFACES} onPick={(surface) => put({ surface })} />
      <Field label={t('title')}>
        <input className="sg-ctl sm-field-input min-w-0" data-testid="writing-rules-try-title" value={input.title} onChange={(e) => put({ title: e.target.value })} />
      </Field>
      <Field label={t('body')}>
        <textarea className="sg-ctl sm-field-input min-w-0" rows={6} data-testid="writing-rules-try-body" value={input.body} onChange={(e) => put({ body: e.target.value })} />
      </Field>
      <div className="sg-row is-center">
        <span className="sg-label" />
        <span className="sg-ctl">
          <button type="button" data-testid="writing-rules-try-run" className="sm-pending sm-btn sm-btn-solid sm-btn-sm" {...checking.props(check)}>
            {t('run')}
          </button>
        </span>
      </div>
      <TryResult result={result} />
    </div>
  );
}

// TryResult —— nothing before the first check; then the findings, or one line saying there are none.
function TryResult({ result }: { result: CheckResult | null }) {
  const t = useTranslations('adminCorpus.rules.try');
  return result === null ? null : (
    <div role="status" className="sg-panel" data-testid="writing-rules-try-result">
      {result.findings.length === 0 && <p className="mono text-meta text-(--color-muted)">{t('clean')}</p>}
      <FindingList findings={result.findings} testid="writing-rules-try-findings" />
    </div>
  );
}
