// /writings — Stripe-Press-style article index page. SSR fetches the first
// page; infinite scroll fills in later pages client-side. Interaction (tag
// filter / open article / scroll loader) lives in WritingsIndex.

import { fetchInstance } from '@/lib/api/instance';
import { fetchWritingsPage } from '@/lib/api/public';
import { WritingsIndex } from '@/components/writings/WritingsIndex';
import { ownerFirstName } from '@/components/visitor/owner-name';
import { titled } from '@/lib/page-metadata';

export const dynamic = 'force-dynamic';
export const generateMetadata = titled('page', 'meta.title.writings');

// The essay index, inside the reader shell (the /writings layout: essay tree + right-rail chat).
export default async function WritingsIndexPage() {
  const initial = await fetchWritingsPage();
  const instance = await fetchInstance();
  // The index names the owner only in a sentence ("…from what Nora has written"): the first name.
  const handle = ownerFirstName(instance.name, instance.handle);
  return (
    <WritingsIndex
      initialWritings={initial.writings}
      initialCursor={initial.next_cursor}
      handle={handle}
    />
  );
}
