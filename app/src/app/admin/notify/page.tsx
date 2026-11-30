import { NotifySection } from '@/components/admin/sections/NotifySection';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('adminNav', 'section.notify');

export default function AdminNotifyPage() {
  return <NotifySection />;
}
