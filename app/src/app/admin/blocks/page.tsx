import { BlocksSection } from '@/components/admin/sections/BlocksSection';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('adminNav', 'section.blocks');

export default function AdminBlocksPage() {
  return <BlocksSection />;
}
