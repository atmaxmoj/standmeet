// The /output shell —— the site's one top bar above every finished piece, the same as /writings'.
// No index lists finished pieces (/writings lists essays), so the bar names no section: home.

import type { ReactNode } from 'react';

import { ConsentBanner } from '@/components/monitor/ConsentBanner';
import { SiteTopBar } from '@/components/page/SiteTopBar';
import { fetchInstance } from '@/lib/api/instance';

export default async function OutputLayout({ children }: { children: ReactNode }) {
  const instance = await fetchInstance();
  return (
    <>
      <SiteTopBar handle={instance.handle} section="home" />
      {children}
      {/* Consent last: window-wide, stuck to the window's bottom, never inside the reading column. */}
      <ConsentBanner />
    </>
  );
}
