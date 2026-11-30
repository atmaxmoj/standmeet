import { TrashSection } from '@/components/admin/sections/TrashSection';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('adminNav', 'section.trash');

export default function AdminTrashPage() {
  return <TrashSection />;
}
