// OAuthGrantsPanel — "connected apps" on /admin/api-mcp: the hosted apps (Claude, ChatGPT…) the
// owner connected by signing in (docs/design/mcp-oauth-connector.md, section 8).
//
// It sits right under the MCP keys: a key is a local program, a grant is a hosted app, and one
// list after the other is the owner's answer to "what can reach my instance". Revoking a grant
// kills its tokens at once.

'use client';

import { useTranslations } from 'next-intl';

import { AdminSectionHead } from '@/components/admin/AdminSectionHead';
import { ConfirmDelete } from '@/components/admin/atoms/ConfirmDelete';
import { ListPane } from '@/components/admin/ListPane';
import { useConnectAddress, useOAuthGrants, type OAuthGrant } from '@/lib/admin/use-oauth-grants';
import { useAction } from '@/lib/ui/use-action';
import { useStamp } from '@/lib/ui/use-stamp';

type Revoke = (id: string) => Promise<void>;

export function OAuthGrantsPanel() {
  const t = useTranslations('adminIntegrations.oauthGrants');
  const hook = useOAuthGrants();
  return (
    <div data-testid="oauth-grants-panel" className="sg-panel">
      <AdminSectionHead>{t('heading')}</AdminSectionHead>
      <p className="sg-prose">{t('intro')}</p>
      <ConnectAddress />
      <ListPane status={hook.status} count={hook.grants.length} empty={<Empty />}>
        <ul className="sg-panel sg-list" data-testid="oauth-grant-list">
          {hook.grants.map((g) => <GrantRow key={g.id} grant={g} revoke={hook.revoke} />)}
        </ul>
      </ListPane>
    </div>
  );
}

// ConnectAddress — the address the owner pastes into the app's "add custom connector" form. It is
// the backend's own resource URI (useConnectAddress); empty until it is known, never guessed.
function ConnectAddress() {
  const t = useTranslations('adminIntegrations.oauthGrants');
  const address = useConnectAddress();
  return (
    <div data-testid="oauth-connect-address" className="sg-row sg-rule">
      <div className="sg-label">{t('addressLabel')}</div>
      <code className="sg-8 mono text-small text-(--color-ink) break-all select-all">{address}</code>
    </div>
  );
}

function Empty() {
  const t = useTranslations('adminIntegrations.oauthGrants');
  return (
    <div data-testid="oauth-grant-list" className="sm-empty mono text-meta text-(--color-faint)">
      {t('empty')}
    </div>
  );
}

function GrantRow({ grant, revoke }: { grant: OAuthGrant; revoke: Revoke }) {
  const tr = useTranslations('adminIntegrations.tokenRow');
  const ts = useTranslations('adminIntegrations.design.claude');
  const stamp = useStamp();
  // A scope the catalog does not know shows as itself (as TokenRow).
  const word = (s: string) => (ts.has(`scope.${s}`) ? ts(`scope.${s}`) : s);
  return (
    <li className="sg-row sg-rule sg-inline-sm" data-row="oauth-grant">
      <div className="sg-8 flex flex-col gap-1">
        <div className="font-serif text-(--color-ink) text-body font-medium tracking-[-0.005em]">
          {grant.client_name}
        </div>
        <div className="mono text-meta tracking-[0.06em] text-(--color-faint)">
          {tr('meta', {
            created: stamp.minute(grant.created_at),
            lastUsed: grant.last_used_at ? stamp.minute(grant.last_used_at) : tr('never'),
          })}
        </div>
        <div
          data-testid={`oauth-grant-scopes-${grant.client_name}`}
          className="mono text-meta tracking-[0.04em] text-(--color-faint)"
        >
          {tr('scopes', { list: grant.scopes.map(word).join(' · ') })}
        </div>
      </div>
      <span className="sg-2 sg-end"><RevokeBtn grant={grant} revoke={revoke} /></span>
    </li>
  );
}

function RevokeBtn({ grant, revoke }: { grant: OAuthGrant; revoke: Revoke }) {
  // Revoking cannot be undone → ask in place first; useAction reports the outcome.
  const run = useAction();
  const t = useTranslations('adminIntegrations.oauthGrants');
  return (
    <ConfirmDelete
      label={t('revoke')} name={grant.client_name} testId={`oauth-grant-revoke-${grant.client_name}`}
      onConfirm={() => run(() => revoke(grant.id), { key: `oauth-grant-revoke:${grant.id}`, success: t('revokedToast') })}
    />
  );
}
