// RuleEditor —— the form for one writing rule: what it is called, where it applies, how strong it
// is, what the writer must do, and the parameters of its kind. Saving sends the whole rule; a rule
// the backend cannot run (a pattern that does not compile) comes back with the reason, shown as it
// is. An edit keeps the id: the id is how a rule is replaced.

'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';

import { Choice, Field, type PutDraft } from '@/components/admin/sections/rules/RuleFields';
import { RuleParams } from '@/components/admin/sections/rules/RuleParams';
import { useRequiredGate } from '@/components/admin/sections/focus-field';
import { saveRule, type Rule } from '@/lib/admin/use-writing-rules';
import {
  EMPTY_DRAFT, KINDS, LEVELS, SCOPES, SURFACES, draftOf, ruleOf, type RuleDraft,
} from '@/lib/admin/writing-rule-draft';
import { ID_INPUT } from '@/lib/ui/identifier-input';
import { useActionState } from '@/lib/ui/use-action';
import { usePending } from '@/lib/ui/use-pending';

const REASON_ID = 'writing-rules-reason';

export function RuleEditor({ initial, onDone }: { initial: Rule | null; onDone: () => void }) {
  const t = useTranslations('adminCorpus.rules.form');
  const [draft, setDraft] = useState<RuleDraft>(initial === null ? EMPTY_DRAFT : draftOf(initial));
  const put: PutDraft = (p) => setDraft((d) => ({ ...d, ...p }));
  const [run, busy] = useActionState();
  const saving = usePending(busy);
  const { missing, gate } = useRequiredGate(REASON_ID);
  const save = () => gate([
    { key: 'needId', testid: 'writing-rules-field-id', value: draft.id },
    { key: 'needMessage', testid: 'writing-rules-field-message', value: draft.message },
  ], () => void run(() => saveRule(ruleOf(draft)).then(onDone), { key: 'writing-rule-save', success: t('saved') }));
  return (
    <div className="sg-panel sg-box" data-testid="writing-rules-form">
      <Head draft={draft} put={put} locked={initial !== null} />
      <Reach draft={draft} put={put} />
      <RuleParams draft={draft} put={put} />
      <div className="sg-row is-center">
        <span className="sg-label" />
        <span className="sg-ctl flex items-center gap-4">
          <button type="button" data-testid="writing-rules-save" className="sm-pending sm-btn sm-btn-solid sm-btn-sm" {...saving.props(save)}>
            {t('save')}
          </button>
          <button type="button" data-testid="writing-rules-cancel" className="sm-btn sm-btn-outline sm-btn-sm" onClick={onDone}>
            {t('cancel')}
          </button>
        </span>
      </div>
      <p id={REASON_ID} data-testid={REASON_ID} className="mono text-meta text-(--color-accent)">
        {missing === null ? null : t(missing.key)}
      </p>
    </div>
  );
}

// Head —— the rule's name, kind and strength, and what the writer must do.
function Head({ draft, put, locked }: { draft: RuleDraft; put: PutDraft; locked: boolean }) {
  const t = useTranslations('adminCorpus.rules.form');
  return (
    <>
      <Field label={t('id')}>
        <input
          {...ID_INPUT} className="sg-ctl sm-field-input min-w-0" data-testid="writing-rules-field-id"
          value={draft.id} readOnly={locked} placeholder="no-summary-closers"
          onChange={(e) => put({ id: e.target.value })}
        />
      </Field>
      <Choice label={t('kind')} testid="writing-rules-field-kind" value={draft.kind} values={KINDS} onPick={(kind) => put({ kind })} />
      <Choice label={t('level')} testid="writing-rules-field-level" value={draft.level} values={LEVELS} onPick={(level) => put({ level })} />
      <p className="sg-under mono text-meta text-(--color-faint)">{t('levelHint')}</p>
      <Field label={t('message')}>
        <input
          className="sg-ctl sm-field-input min-w-0" data-testid="writing-rules-field-message"
          value={draft.message} placeholder={t('messagePlaceholder')}
          onChange={(e) => put({ message: e.target.value })}
        />
      </Field>
    </>
  );
}

// Reach —— where the rule applies: the surfaces, the part of the entry, one language's panes.
function Reach({ draft, put }: { draft: RuleDraft; put: PutDraft }) {
  const t = useTranslations('adminCorpus.rules.form');
  const flip = (s: string) => put({
    surfaces: draft.surfaces.includes(s) ? draft.surfaces.filter((x) => x !== s) : [...draft.surfaces, s],
  });
  return (
    <>
      <div className="sg-row is-center" role="group" aria-label={t('surfaces')}>
        <span className="sg-label">{t('surfaces')}</span>
        <span className="sg-ctl flex flex-wrap gap-x-4 gap-y-2">
          {SURFACES.map((s) => (
            <label key={s} className="sm-hit inline-flex items-center gap-2 mono text-small text-(--color-ink)">
              <input type="checkbox" data-testid={`writing-rules-surface-${s}`} checked={draft.surfaces.includes(s)} onChange={() => flip(s)} />
              <span>{s}</span>
            </label>
          ))}
        </span>
      </div>
      <Choice label={t('scope')} testid="writing-rules-field-scope" value={draft.scope} values={SCOPES} onPick={(scope) => put({ scope })} />
      <Field label={t('lang')}>
        <input
          {...ID_INPUT} className="sg-ctl sm-field-input min-w-0" data-testid="writing-rules-field-lang"
          value={draft.lang} placeholder={t('langPlaceholder')} onChange={(e) => put({ lang: e.target.value })}
        />
      </Field>
      <label className="sg-row is-center">
        <span className="sg-label">{t('enabled')}</span>
        <span className="sg-ctl">
          <input type="checkbox" data-testid="writing-rules-field-enabled" checked={draft.enabled} onChange={(e) => put({ enabled: e.target.checked })} />
        </span>
      </label>
    </>
  );
}
