import { ApiSection } from '@/components/admin/sections/ApiSection';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('adminNav', 'section.api-mcp');

export default function AdminAPIMCPPage() {
  return <ApiSection />;
}
