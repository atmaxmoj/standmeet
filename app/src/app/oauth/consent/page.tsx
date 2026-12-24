// /oauth/consent — where a hosted app (Claude, ChatGPT…) sends the owner to allow or deny its
// access to the instance (docs/design/mcp-oauth-connector.md, section 6). The backend's
// /oauth/authorize redirects here with ?request=<id>, or ?error=<code> when it refused the app.
//
// The page itself is public; the request is read with the owner session, and a visitor without
// one is sent to /login and back.
//
// `<Suspense>`: the panel reads `useSearchParams()`, which Next's static prerender cannot see.

import { Suspense } from 'react';

import { AuthShell } from '@/components/auth/AuthShell';
import { ConsentPanel } from '@/components/auth/ConsentPanel';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('page', 'meta.title.oauthConsent');

export default function OAuthConsentPage() {
  return (
    <AuthShell>
      <Suspense fallback={null}>
        <ConsentPanel />
      </Suspense>
    </AuthShell>
  );
}
