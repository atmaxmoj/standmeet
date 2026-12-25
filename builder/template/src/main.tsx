// main.tsx — builder template entry. Mounts the owner's default-exported
// component to #root. runner.mjs writes src/owner-entry.tsx → owner/<entry>.
import { createRoot, hydrateRoot } from 'react-dom/client';
import { id as siteSDK } from '@standmeet/site';

import './theme.css'; // the StandMeet design system (tokens + fonts + base), for every page.
import { track } from './track'; // traffic instrumentation, for every page (see track.ts).
import OwnerApp from './owner-entry';

// __SITE_ID__ — the SDK this page was prerendered with (vite.config.ts).
declare const __SITE_ID__: string;

const el = document.getElementById('root');
if (el) {
  // The build prerenders the page into #root (prerender.mjs), so a no-JS reader already has the
  // prose. On the SDK it was prerendered with, hydrate onto that DOM: interactive without a flash.
  // On a newer one its widgets may render other markup, and React keeps the old attributes when
  // markup differs — so draw the page fresh in place of the prerendered copy. The same when the
  // prerender was skipped (empty shell).
  if (el.childElementCount > 0 && siteSDK === __SITE_ID__) hydrateRoot(el, <OwnerApp />);
  else createRoot(el).render(<OwnerApp />);
}
track();
