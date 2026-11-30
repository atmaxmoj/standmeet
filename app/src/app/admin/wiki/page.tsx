import { WikiSection } from '@/components/admin/sections/WikiSection';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('adminNav', 'section.wiki');

export default function AdminWikiPage() {
  return <WikiSection />;
}
