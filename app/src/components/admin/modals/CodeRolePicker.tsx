// CodeRolePicker — the role dropdown inside the code create modal. A.3-IAM.
// Split out to keep CreateCodeFields.tsx under max-lines.
//
// The roles list pages (docs/design/paging.md): the dropdown offers the first page and a search
// narrows it on the server.

import { useTranslations } from 'next-intl';
import { useId } from 'react';

import { PickerSearchField } from '@/components/admin/PickerSearchField';
import { SelectField } from '@/components/atoms/SelectField';
import { useRolePicker, type RolePicker } from '@/lib/admin/use-roles';
import type { CodeFormHook } from '@/lib/admin/use-code-form';

type Props = { form: CodeFormHook };
const FORM_NS = 'adminAccess.codeUi.form';

export function CodeRolePicker({ form }: Props) {
  const picker = useRolePicker();
  const selectID = useId();
  const t = useTranslations(FORM_NS);
  return (
    // The subtitle says **what happens if left blank**: the default is `invited`
    // (can read your curated corpus), because issuing a code is itself an invitation.
    // To grant only the public slice, pick `public` in the dropdown.
    <CodeRolePickerSection selectID={selectID} title={t('readsTitle')}>
      <CodeRolePickerSelect form={form} picker={picker} selectID={selectID} />
    </CodeRolePickerSection>
  );
}

function CodeRolePickerSelect({
  form, picker, selectID,
}: { form: CodeFormHook; picker: RolePicker; selectID: string }) {
  // Owners never meet the word "role" here: the choice is said as which notes the code reads.
  // The group kicker is the select's own <label>; the search row has its short "find" kicker.
  const t = useTranslations('adminAccess.codeUi');
  return (
    <>
      <PickerSearchField
        value={picker.query} onChange={picker.setQuery} testid="code-field-role-search"
        placeholder={t('form.findNotes')}
      />
      <SelectField
        id={selectID}
        className="w-full"
        value={form.values.assumedRoleID}
        onChange={(e) => form.setAssumedRoleID(e.target.value)}
        testid="code-field-role"
      >
        <option value="">{t('builtInRole')}</option>
        {picker.page.items.map((r) => (
          <option key={r.id} value={r.id}>{r.name}</option>
        ))}
      </SelectField>
    </>
  );
}

function CodeRolePickerSection({
  selectID, title, subtitle, children,
}: { selectID: string; title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <div className="flex items-baseline gap-3">
        <label htmlFor={selectID} className="sm-field-label">{title}</label>
        {subtitle && (
          <span className="mono text-meta text-(--color-faint)">{subtitle}</span>
        )}
      </div>
      {children}
    </div>
  );
}
