// c/[slug]/page.tsx — the coded-conversation landing route `/c/<slug>`.
//
// After a visitor redeems a code, the URL is rewritten to `/c/<slug>` (see code-landing.ts): the raw
// `?code=` leaves the address bar and the chat gets a stable path. This route serves a reload or a
// re-share of that path. The slug is a LOCATOR, not a credential: it carries no code, so authorization
// still comes only from the stored session. A visitor who opens `/c/<slug>` with no session sees the
// identity fallback (HomeFallback) — no chat, no access — exactly as bare `/` does for a stranger.
//
// hasCode is false here: there is no `?code=` on this path to absorb, so nothing forces the picker.
// A returning visitor with a stored session lands straight in ChatRoom; everyone else falls through.

import { redirect } from 'next/navigation';

import { fetchInstance } from '@/lib/api/instance';
import { titled } from '@/lib/page-metadata';

import { VisitorRoot } from '@/app/visitor-root';

// The room's own title; the root template adds the owner's name (ChatRoom sets the same one when
// a code is redeemed on `/` and the URL is rewritten in place).
export const generateMetadata = titled('page', 'meta.title.room');

export default async function CodedLanding() {
  const instance = await fetchInstance();
  // unclaimed → server redirect to /setup?t=TOKEN (redirect() throws, so nothing below runs).
  instance.claimed || redirect(`/setup?t=${instance.setup_token ?? ''}`);
  // hasQuestion is false: `/c/<slug>` is a code landing (reload / re-share), not a reader's ?q=
  // ask. A returning session lands in ChatRoom; a stranger falls through to HomeFallback, as before.
  return (
    <VisitorRoot
      name={instance.name} handle={instance.handle}
      hasCode={false} hasQuestion={false}
    />
  );
}
