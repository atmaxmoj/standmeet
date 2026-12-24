// WritingRulesSection —— /admin/rules. The owner's writing rules: what the instance checks on each
// write to the corpus (docs/design/writing-guides-and-rules.md). A hard rule refuses the write, a
// soft rule stores it and reports. The page lists the rules with what the gate did under each in
// the last 30 days, edits them, tries a text against them, and lists stored entries that break
// them. Decisions live in the backend; this file places strings.

'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';

import { AdminSectionHead } from '@/components/admin/AdminSectionHead';
import { ListPane } from '@/components/admin/ListPane';
import { HEADER_ACTION_CLS, SectionHeader } from '@/components/admin/SectionHeader';
import { RuleAudit } from '@/components/admin/sections/rules/RuleAudit';
import { RuleEditor } from '@/components/admin/sections/rules/RuleEditor';
import { RuleRow } from '@/components/admin/sections/rules/RuleRow';
import { RuleTry } from '@/components/admin/sections/rules/RuleTry';
import { reloadRules, useWritingRules, type Rule } from '@/lib/admin/use-writing-rules';
import { useEffectErrorToast } from '@/lib/ui/toast';

// Editing —— the form is closed, open on a new rule, or open on a stored one.
type Editing = { rule: Rule | null; key: string } | null;

export function WritingRulesSection() {
  const t = useTranslations('adminCorpus.rules');
  const hook = useWritingRules();
  useEffectErrorToast(hook.error);
  // The counts are of writes made elsewhere (the editor, an AI client): read them on each visit.
  useEffect(() => { void reloadRules(); }, []);
  const [editing, setEditing] = useState<Editing>(null);
  return (
    <div data-testid="writing-rules">
      <SectionHeader
        slug="rules"
        count={String(hook.rules.length)}
        action={(
          <button type="button" data-testid="writing-rules-new" className={HEADER_ACTION_CLS} onClick={() => setEditing({ rule: null, key: 'new' })}>
            {t('new')}
          </button>
        )}
      />
      <div className="sg-stack">
        <p className="sg-prose">{t('intro')}</p>
        <EditorSlot editing={editing} onDone={() => setEditing(null)} />
        <ListPane status={hook.status} count={hook.rules.length} empty={<Empty />}>
          <ul className="sg-panel sg-list" data-testid="writing-rules-list">
            {hook.rules.map((r) => <RuleRow key={r.id} rule={r} onEdit={() => setEditing({ rule: r, key: r.id })} />)}
          </ul>
        </ListPane>
        <section className="sg-panel">
          <AdminSectionHead>{t('try.heading')}</AdminSectionHead>
          <RuleTry />
        </section>
        <section className="sg-panel">
          <AdminSectionHead>{t('audit.heading')}</AdminSectionHead>
          <RuleAudit />
        </section>
      </div>
    </div>
  );
}

// EditorSlot —— the form, keyed by the rule it opened on so a second "edit" starts from that rule.
function EditorSlot({ editing, onDone }: { editing: Editing; onDone: () => void }) {
  return editing === null
    ? null
    : <RuleEditor key={editing.key} initial={editing.rule} onDone={onDone} />;
}

function Empty() {
  const t = useTranslations('adminCorpus.rules');
  return (
    <p data-testid="writing-rules-list" className="sm-empty mono text-meta text-(--color-faint)">
      {t('empty')}
    </p>
  );
}
