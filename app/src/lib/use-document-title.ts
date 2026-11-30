// useDocumentTitle —— a client view names the tab "<page> — <owner>" (lib/page-title.ts) while it
// is on screen, and puts the previous title back when it leaves. The owner's name is the root
// layout's <meta name="application-name">, emitted from the same name as the title template.
//
// Two views need it:
//   · the room: a code redeemed on `/` rewrites the URL in place, so no route metadata runs.
//   · the admin sections: a click is served from the cached loading shell, and the section's
//     metadata streams in after that commit. Next's route announcer reads document.title on the
//     commit, saw the old title, and said nothing. This effect runs in the same commit, before the
//     announcer's (it sits earlier in the tree), so the announcer reads the new title.

'use client';

import { useEffect } from 'react';

import { siteTitle } from '@/lib/page-title';

// siteName —— read once, while the server-rendered head is whole: during a client navigation the
// metadata is swapped out until the new page's streams in, and a read then found no meta.
let name = '';
function siteName(): string {
  name ||= document.querySelector<HTMLMetaElement>('meta[name="application-name"]')?.content ?? '';
  return name;
}

export function useDocumentTitle(page: string, enabled = true): void {
  useEffect(() => {
    if (!enabled) return undefined;
    const before = document.title;
    document.title = siteTitle(page, siteName());
    return () => { document.title = before; };
  }, [page, enabled]);
}
