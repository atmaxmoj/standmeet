// CodeProviderPicker — the provider dropdown inside the code create modal.
//
// Empty option = unspecified: this code inherits the role's provider, or the owner
// default if the role has none either. Picking one **overrides the role** — the code
// is the ticket that's actually handed out, so it's more specific. Options come from
// /admin/providers (that page's "provider book").

import { useTranslations } from 'next-intl';
import { useId } from 'react';

import { ProviderSelect } from '@/components/admin/atoms/ProviderSelect';
import type { CodeFormHook } from '@/lib/admin/use-code-form';

export function CodeProviderPicker({ form }: { form: CodeFormHook }) {
  const t = useTranslations('adminShell.codeModal');
  const titleID = useId();
  return (
    // The label names the <select> itself (aria-labelledby on the control). A field label, not a
    // heading: as an h3 it skipped a level under the dialog's h1.
    <div className="space-y-2">
      <div className="flex items-baseline gap-3">
        <span id={titleID} className="sm-field-label">
          {t('providerTitle')}
        </span>
        <span className="mono text-meta text-(--color-faint)">{t('providerSubtitle')}</span>
      </div>
      <ProviderSelect
        value={form.values.providerID}
        onChange={form.setProviderID}
        inheritLabel={t('providerInherit')}
        testid="code-field-provider"
        labelledBy={titleID}
      />
    </div>
  );
}
