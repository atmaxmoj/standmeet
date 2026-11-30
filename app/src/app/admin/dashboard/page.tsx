import { DashboardSection } from '@/components/admin/sections/DashboardSection';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('adminNav', 'section.dashboard');

export default function AdminDashboardPage() {
  return <DashboardSection />;
}
