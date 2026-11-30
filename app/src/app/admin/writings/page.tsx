import { WritingsSection } from '@/components/admin/sections/WritingsSection';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('adminNav', 'section.writings');

export default function AdminWritingsPage() {
  return <WritingsSection />;
}
