import { ListingsSection } from '@/components/admin/sections/ListingsSection';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('adminNav', 'section.listings');

export default function AdminListingsPage() {
  return <ListingsSection />;
}
