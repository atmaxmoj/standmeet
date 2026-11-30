import { RequestsSection } from '@/components/admin/sections/RequestsSection';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('adminNav', 'section.requests');

export default function AdminRequestsPage() {
  return <RequestsSection />;
}
