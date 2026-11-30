import { DraftsSection } from '@/components/admin/sections/DraftsSection';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('adminNav', 'section.drafts');

export default function AdminDraftsPage() {
  return <DraftsSection />;
}
