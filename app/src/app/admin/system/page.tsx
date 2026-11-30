import { SystemSection } from '@/components/admin/sections/SystemSection';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('adminNav', 'section.system');

export default function AdminSystemPage() {
  return <SystemSection />;
}
