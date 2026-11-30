import { ApplicationsSection } from '@/components/admin/sections/ApplicationsSection';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('adminNav', 'section.applications');

export default function AdminApplicationsPage() {
  return <ApplicationsSection />;
}
