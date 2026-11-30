// CodePromptPicker — the per-code prompt dropdown inside the code create modal (#104).
// References the centrally-managed prompts library; '' = none attached (persona
// comes only from the role). Split out to keep CreateCodeFields.tsx under max-lines;
// same structure as CodeRolePicker.

import { useTranslations } from 'next-intl';
import { useId } from 'react';

import { SelectField } from '@/components/atoms/SelectField';
import { usePrompts, type PromptView } from '@/lib/admin/use-prompts';
import type { CodeFormHook } from '@/lib/admin/use-code-form';

type Props = { form: CodeFormHook };

export function CodePromptPicker({ form }: Props) {
  const hook = usePrompts();
  const titleID = useId();
  const t = useTranslations('adminAccess');
  return (
    <CodePromptSection titleID={titleID} title={t('common.prompt')} subtitle={t('codeUi.form.promptSubtitle')}>
      <CodePromptSelect form={form} prompts={hook.prompts} labelledBy={titleID} />
    </CodePromptSection>
  );
}

function CodePromptSelect({
  form, prompts, labelledBy,
}: { form: CodeFormHook; prompts: readonly PromptView[]; labelledBy: string }) {
  const t = useTranslations('adminShell.codeModal');
  return (
    <SelectField
      aria-labelledby={labelledBy}
      className="w-full"
      value={form.values.promptID}
      onChange={(e) => form.setPromptID(e.target.value)}
      testid="code-field-prompt"
    >
      <option value="">{t('promptNone')}</option>
      {prompts.map((p) => (
        <option key={p.id} value={p.id}>{p.name}</option>
      ))}
    </SelectField>
  );
}

function CodePromptSection({
  titleID, title, subtitle, children,
}: { titleID: string; title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <div className="flex items-baseline gap-3">
        <span id={titleID} className="sm-field-label">{title}</span>
        {subtitle && (
          <span className="mono text-meta text-(--color-faint)">{subtitle}</span>
        )}
      </div>
      {children}
    </div>
  );
}
