// ProvidersSection —— /admin/providers. The owner's provider book on its own nav entry: every
// provider a turn can be sent to, which one is the default (used when neither the access code nor
// the role names another), and — for a metered/free provider — its token budget + auto-refill
// schedule. Moved out of api-mcp so provider settings have their own home. The default-entry form
// (AIProviderPanel) sits above the book: both write the same provider table, so this page is its
// only home — it used to linger on api·mcp as a second one.

'use client';

import { useTranslations } from 'next-intl';

import { SectionHeader } from '@/components/admin/SectionHeader';
import { AIProviderPanel } from '@/components/admin/sections/api/AIProviderPanel';
import { ProviderBookPanel } from '@/components/admin/sections/api/ProviderBookPanel';
import { groupMessageKey, groupOf } from '@/lib/admin/nav';

export function ProvidersSection() {
  // The kicker is the sidebar group's own name (one source: adminNav.group.*).
  const nav = useTranslations('adminNav');
  return (
    <>
      <SectionHeader kicker={nav(groupMessageKey(groupOf('providers').id))} slug="providers" />
      <div className="sg-stack">
        <AIProviderPanel />
        <ProviderBookPanel />
      </div>
    </>
  );
}
