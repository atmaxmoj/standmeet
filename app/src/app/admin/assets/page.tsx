import { AssetsSection } from '@/components/admin/sections/AssetsSection';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('adminNav', 'section.assets');

export default function AdminAssetsPage() {
  return <AssetsSection />;
}
