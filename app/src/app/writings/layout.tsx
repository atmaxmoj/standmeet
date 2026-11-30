// The /writings shell —— the site's one top bar (the same one home, gate and notes wear) above the
// index and every essay. Mounted once here, like /wiki's, so moving between essays keeps it still.

import type { ReactNode } from 'react';

import { ConsentBanner } from '@/components/monitor/ConsentBanner';
import { SiteTopBar } from '@/components/page/SiteTopBar';
import { fetchInstance } from '@/lib/api/instance';

export default async function WritingsLayout({ children }: { children: ReactNode }) {
  const instance = await fetchInstance();
  return (
    <>
      <SiteTopBar handle={instance.handle} section="essays" />
      {children}
      {/* Consent last: window-wide, stuck to the window's bottom, never inside the reading column. */}
      <ConsentBanner />
    </>
  );
}
