import { SourcesSection } from '@/components/admin/sections/SourcesSection';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('adminNav', 'section.sources');

export default function AdminSourcesPage() {
  return <SourcesSection />;
}
