import { MonitorSection } from '@/components/admin/sections/MonitorSection';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('adminNav', 'section.monitor');

export default function AdminMonitorPage() {
  return <MonitorSection />;
}
