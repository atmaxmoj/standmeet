// /writings — Stripe-Press-style article index page. SSR fetches the first
// page; infinite scroll fills in later pages client-side. Interaction (tag
// filter / open article / scroll loader) lives in WritingsIndex.

import { fetchInstance } from '@/lib/api/instance';
import { fetchWritingsPage } from '@/lib/api/public';
import { WritingsIndex } from '@/components/writings/WritingsIndex';
import { WritingTreeAside } from '@/components/writings/WritingTreeAside';
import { ownerFirstName } from '@/components/visitor/owner-name';
import { titled } from '@/lib/page-metadata';

export const dynamic = 'force-dynamic';
export const generateMetadata = titled('page', 'meta.title.writings');

// reader design: 240px writing tree sidebar (reuses LazyTree) + main blog
// index column. reader is the entry page for writings (owner's call) —
// read-only, no chat.
export default async function WritingsIndexPage() {
  const initial = await fetchWritingsPage();
  const instance = await fetchInstance();
  // The index names the owner only in a sentence ("…from what Nora has written"): the first name.
  const handle = ownerFirstName(instance.name, instance.handle);
  return (
    <div className="sm-span-12 sm-gap-gutter flex items-start">
      <div className="hidden lg:block pt-12 sm-aside-3">
        <WritingTreeAside activeSlug="" />
      </div>
      <div className="min-w-0 flex-1">
        <WritingsIndex
          initialWritings={initial.writings}
          initialCursor={initial.next_cursor}
          handle={handle}
        />
      </div>
    </div>
  );
}
