// RuleParams —— the parameters of a rule's kind. A forbid or require rule matches phrases or a
// pattern; a limit counts a unit against a bound; a builtin is a check the code supplies, and the
// citations check needs a style. Only the fields of the chosen kind are shown, and only they are
// sent (writing-rule-draft's ruleOf).

'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { Choice, Field, type PutDraft } from '@/components/admin/sections/rules/RuleFields';
import { CHECKS, PERS, STYLES, UNITS, type RuleDraft } from '@/lib/admin/writing-rule-draft';

type Params = (p: { draft: RuleDraft; put: PutDraft }) => ReactNode;

const PARAMS: Record<string, Params> = {
  forbid: MatcherParams,
  require: RequireParams,
  limit: LimitParams,
  builtin: BuiltinParams,
};

export function RuleParams({ draft, put }: { draft: RuleDraft; put: PutDraft }) {
  const Fields = PARAMS[draft.kind] ?? MatcherParams;
  return <Fields draft={draft} put={put} />;
}

function MatcherParams({ draft, put }: { draft: RuleDraft; put: PutDraft }) {
  const t = useTranslations('adminCorpus.rules.form');
  return (
    <>
      <Field label={t('phrases')}>
        <textarea
          className="sg-ctl sm-field-input min-w-0" rows={4} data-testid="writing-rules-field-phrases"
          value={draft.phrases} onChange={(e) => put({ phrases: e.target.value })}
        />
      </Field>
      <Field label={t('pattern')}>
        <input
          className="sg-ctl sm-field-input sm-mono min-w-0" data-testid="writing-rules-field-pattern"
          autoCapitalize="none" autoCorrect="off" spellCheck={false}
          value={draft.pattern} onChange={(e) => put({ pattern: e.target.value })}
        />
      </Field>
    </>
  );
}

function Bound({ which, draft, put }: { which: 'min' | 'max'; draft: RuleDraft; put: PutDraft }) {
  const t = useTranslations('adminCorpus.rules.form');
  return (
    <Field label={t(which)}>
      <input
        className="sg-2 sm-field-input sm-mono min-w-0" inputMode="numeric" data-testid={`writing-rules-field-${which}`}
        value={draft[which]} onChange={(e) => put({ [which]: e.target.value })}
      />
    </Field>
  );
}

function RequireParams({ draft, put }: { draft: RuleDraft; put: PutDraft }) {
  return (
    <>
      <MatcherParams draft={draft} put={put} />
      <Bound which="min" draft={draft} put={put} />
    </>
  );
}

function LimitParams({ draft, put }: { draft: RuleDraft; put: PutDraft }) {
  const t = useTranslations('adminCorpus.rules.form');
  return (
    <>
      <Choice label={t('unit')} testid="writing-rules-field-unit" value={draft.unit} values={UNITS} onPick={(unit) => put({ unit })} />
      <Choice label={t('per')} testid="writing-rules-field-per" value={draft.per} values={PERS} onPick={(per) => put({ per })} />
      <Bound which="min" draft={draft} put={put} />
      <Bound which="max" draft={draft} put={put} />
    </>
  );
}

function BuiltinParams({ draft, put }: { draft: RuleDraft; put: PutDraft }) {
  const t = useTranslations('adminCorpus.rules.form');
  return (
    <>
      <Choice label={t('check')} testid="writing-rules-field-check" value={draft.check} values={CHECKS} onPick={(check) => put({ check })} />
      {draft.check === 'citations' && (
        <Choice label={t('style')} testid="writing-rules-field-style" value={draft.style} values={STYLES} onPick={(style) => put({ style })} />
      )}
    </>
  );
}
