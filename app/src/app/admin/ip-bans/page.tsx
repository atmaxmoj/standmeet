import { SecuritySection } from '@/components/admin/sections/SecuritySection';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('adminNav', 'section.ip-bans');

export default function AdminIPBansPage() {
  return <SecuritySection />;
}
