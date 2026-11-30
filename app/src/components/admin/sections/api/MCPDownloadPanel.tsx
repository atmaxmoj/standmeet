// MCPDownloadPanel — hands owner the real MCP endpoint (what Claude Desktop
// / Cursor point at). Honesty fix: it used to pretend a downloadable
// standmeet-mcp binary existed — all 4 platform links pointed at a
// nonexistent github.com/standmeet/mcp-client, the filename/size (11 MB etc.)
// were all made up, and clicking them was a dead link. The endpoint itself
// is real (#143 as-MCP-server facade: /mcp, Sigv1 auth). The stdio client
// (npx standmeet-mcp) is published on npm and used by the config in
// MCPClientPanel above, so the note now honestly says that's the actual path
// (F-M-1: the old copy said "wrapper not yet published", contradicting the
// config served on the same page).

'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';

import { AdminSectionHead } from '@/components/admin/AdminSectionHead';

// useMcpEndpoint — this instance's MCP endpoint (origin/mcp under a
// single-domain deployment). Reads window only after mount to avoid an
// SSR mismatch.
function useMcpEndpoint(): string {
  const [origin, setOrigin] = useState('');
  useEffect(() => { setOrigin(window.location.origin); }, []);
  return `${origin}/mcp`;
}

export function MCPDownloadPanel() {
  const endpoint = useMcpEndpoint();
  const t = useTranslations('adminIntegrations.mcpDownload');
  return (
    <div className="sg-panel">
      <Header />
      <p className="sg-prose">
        {t('intro')}
      </p>
      <EndpointBlock endpoint={endpoint} />
      <p className="sg-7 mono text-meta text-(--color-faint)">
        {t('note')}
      </p>
    </div>
  );
}

function Header() {
  const t = useTranslations('adminIntegrations.mcpDownload');
  return (
    <AdminSectionHead aside={t('badge')}>{t('heading')}</AdminSectionHead>
  );
}

function EndpointBlock({ endpoint }: { endpoint: string }) {
  const t = useTranslations('adminIntegrations.mcpDownload');
  return (
    <div
      data-testid="mcp-endpoint"
      className="sg-row sg-rule"
    >
      <div className="sg-label">
        {t('endpointLabel')}
      </div>
      <code className="sg-8 mono text-small text-(--color-ink) break-all select-all">{endpoint}</code>
    </div>
  );
}
