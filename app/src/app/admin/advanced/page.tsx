import { AdvancedSection } from '@/components/admin/sections/AdvancedSection';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('adminNav', 'section.advanced');

export default function AdminAdvancedPage() {
  return <AdvancedSection />;
}
