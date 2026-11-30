import { BlockMapSection } from '@/components/admin/sections/BlockMapSection';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('adminNav', 'section.blockMap');

export default function AdminBlockMapPage() {
  return <BlockMapSection />;
}
