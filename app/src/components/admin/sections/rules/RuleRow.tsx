// RuleRow —— one writing rule in the list: its id and strength, where it applies, its instruction,
// what the gate did under it in the last 30 days, its switch, and its last findings on demand. A
// hard rule with many refusals from one client is a rule agents cannot meet; a rule with no finding
// at all may read nothing. The counts are how the owner sees either.

'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';

import { ConfirmDelete } from '@/components/admin/atoms/ConfirmDelete';
import { Toggle } from '@/components/atoms/Toggle';
import { fetchRuleLog, removeRule, saveRule, type LogRow, type Rule } from '@/lib/admin/use-writing-rules';
import { useAction } from '@/lib/ui/use-action';
import { useStamp } from '@/lib/ui/use-stamp';

export function RuleRow({ rule, onEdit }: { rule: Rule; onEdit: () => void }) {
  const t = useTranslations('adminCorpus.rules');
  const [log, setLog] = useState<LogRow[] | null>(null);
  const run = useAction();
  const showLog = () => run(() => fetchRuleLog(rule.id).then(setLog), { key: `rule-log:${rule.id}` });
  return (
    <li className="sg-row sg-rule" data-row="writing-rule" data-testid={`writing-rules-row-${rule.id}`}>
      <RuleFacts rule={rule} />
      <span className="sg-2 sg-end flex flex-wrap items-center justify-end gap-3">
        <RuleSwitch rule={rule} />
        <button type="button" data-testid={`writing-rules-edit-${rule.id}`} className="sm-btn sm-btn-ghost sm-btn-sm sm-hit" onClick={onEdit}>
          {t('edit')}
        </button>
        <ConfirmDelete
          label={t('delete')} name={rule.id} testId={`writing-rules-delete-${rule.id}`}
          onConfirm={() => run(() => removeRule(rule.id), { key: `rule-delete:${rule.id}`, success: t('deleted') })}
        />
      </span>
      <button type="button" data-testid={`writing-rules-log-${rule.id}`} className="sg-3 sm-hit justify-self-start mono text-meta text-(--color-muted) hover:text-(--color-ink) underline underline-offset-4" onClick={showLog}>
        {t('log.show')}
      </button>
      <LogRows rows={log} id={rule.id} />
    </li>
  );
}

function RuleFacts({ rule }: { rule: Rule }) {
  const t = useTranslations('adminCorpus.rules');
  return (
    <div className="sg-8 flex flex-col gap-1">
      <div className="flex flex-wrap items-baseline gap-3">
        <span id={`writing-rule-name-${rule.id}`} className="mono text-small text-(--color-ink) break-all">{rule.id}</span>
        <span data-testid={`writing-rules-strength-${rule.id}`} data-level={rule.level} className="mono text-meta tracking-[0.14em] uppercase text-(--color-accent)">
          {rule.level === 'hard' ? t('strength.hard') : t('strength.soft')}
        </span>
        <span className="mono text-meta text-(--color-faint)">{t('on', { list: rule.surfaces.join(' · ') })}</span>
      </div>
      <div className="font-serif text-body text-(--color-ink)">{rule.message}</div>
      <RuleCounts rule={rule} />
    </div>
  );
}

// RuleCounts —— what the gate did under this rule in the last 30 days.
function RuleCounts({ rule }: { rule: Rule }) {
  const t = useTranslations('adminCorpus.rules');
  return (
    <div className="mono text-meta text-(--color-faint) flex flex-wrap gap-x-4">
      <span data-testid={`writing-rules-refused-${rule.id}`}>{t('refused', { n: rule.rejected_30d ?? 0 })}</span>
      <span data-testid={`writing-rules-stored-${rule.id}`}>{t('letThrough', { n: rule.stored_30d ?? 0 })}</span>
      <span>{t('days')}</span>
    </div>
  );
}

// RuleSwitch —— a rule that is off is kept and not run. The switch sends the whole rule back with
// the other state: a rule is replaced by its id, never patched.
function RuleSwitch({ rule }: { rule: Rule }) {
  const run = useAction();
  return (
    <Toggle
      on={rule.enabled} labelledBy={`writing-rule-name-${rule.id}`} testid={`writing-rules-toggle-${rule.id}`}
      onToggle={() => run(() => saveRule({ ...rule, enabled: !rule.enabled }), { key: `rule-toggle:${rule.id}` })}
    />
  );
}

// LogRows —— the rule's last findings at write entries. Nothing until the owner asks.
function LogRows({ rows, id }: { rows: LogRow[] | null; id: string }) {
  const t = useTranslations('adminCorpus.rules.log');
  return rows === null ? null : (
    <ul className="sg-panel sg-list" data-testid={`writing-rules-log-rows-${id}`}>
      {rows.length === 0 && <li className="mono text-meta text-(--color-faint)">{t('empty')}</li>}
      {rows.map((r, i) => <LogLine key={`${r.at}:${i}`} row={r} />)}
    </ul>
  );
}

function LogLine({ row }: { row: LogRow }) {
  const t = useTranslations('adminCorpus.rules.log');
  const stamp = useStamp();
  const outcome = row.outcome === 'rejected' ? t('rejected') : t('stored');
  return (
    <li className="sg-row" data-row="rule-log" data-outcome={row.outcome}>
      <span className="sg-3 mono text-meta text-(--color-faint)">{stamp.minute(row.at)}</span>
      <span className="sg-3 mono text-meta text-(--color-muted)">{[row.operation, row.client].filter(Boolean).join(' · ')}</span>
      <span className="sg-4 mono text-meta text-(--color-ink) break-all">{`${outcome}: ${row.found}`}</span>
    </li>
  );
}
