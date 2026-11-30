// MCPClientPanel — install-instructions panel on /admin/api-mcp. As of
// Phase C, the client points to owner's local credentials.json (keyId +
// privateKeyPem) via `STANDMEET_CREDS_PATH`; a plaintext key no longer goes
// into an env var.

'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';

import { MCP_CLIENTS, type MCPClient } from '@/lib/admin/use-tokens';

// useInstanceOrigin —— the address the owner is looking at, which is the address their client must
// call. Read after mount: the server render has no window, and the two renders must agree.
function useInstanceOrigin(): string {
  const [origin, setOrigin] = useState('');
  useEffect(() => { setOrigin(window.location.origin); }, []);
  return origin;
}

export function MCPClientPanel() {
  const [clientId, setClientId] = useState<MCPClient['id']>(MCP_CLIENTS[0]!.id);
  const client = pickClient(clientId);
  const HOST = useInstanceOrigin();
  const snippet = client.snippet(HOST);
  return (
    <div
      className="sg-panel"
      data-testid="mcp-install-panel"
    >
      {/* No heading of its own: it is step 2 on the page, and the step says what to do. */}
      <ClientTabs current={clientId} setClient={setClientId} />
      <PathRow path={client.path.replace('{host}', HOST)} />
      <SnippetBlock snippet={snippet} />
      <PanelFoot />
    </div>
  );
}

function pickClient(id: MCPClient['id']): MCPClient {
  return MCP_CLIENTS.find((c) => c.id === id) ?? MCP_CLIENTS[0]!;
}

function ClientTabs({
  current, setClient,
}: { current: MCPClient['id']; setClient: (id: MCPClient['id']) => void }) {
  return (
    <div className="sg-row sg-tabs border-b border-(--color-rule)">
      {MCP_CLIENTS.map((c) => (
        <ClientTab key={c.id} client={c} active={c.id === current} onClick={() => setClient(c.id)} />
      ))}
    </div>
  );
}

function ClientTab({
  client, active, onClick,
}: { client: MCPClient; active: boolean; onClick: () => void }) {
  const cls = active
    ? 'text-(--color-ink) border-b border-(--color-accent) -mb-px'
    : 'text-(--color-muted) hover:text-(--color-ink)';
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid={`mcp-client-tab-${client.id}`}
      className={`sm-hit sg-2 justify-self-start mono text-meta tracking-[0.12em] uppercase py-2 transition-colors ${cls}`}
    >
      {client.label}
    </button>
  );
}

function PathRow({ path }: { path: string }) {
  const t = useTranslations('adminIntegrations.mcpClient');
  return (
    <div className="sg-row">
      <div className="sg-label">{t('filePath')}</div>
      <div className="sg-8 mono text-small text-(--color-ink) break-all">{path}</div>
    </div>
  );
}

function SnippetBlock({ snippet }: { snippet: string }) {
  return (
    <pre
      data-testid="mcp-snippet"
      className="sg-box mono text-small text-(--color-ink) bg-(--color-paper) whitespace-pre-wrap break-all"
    >
{snippet}
    </pre>
  );
}

function PanelFoot() {
  const t = useTranslations('adminIntegrations.mcpClient');
  return (
    <div className="sg-7 mono text-meta text-(--color-faint)">
      {t('foot')}
    </div>
  );
}
