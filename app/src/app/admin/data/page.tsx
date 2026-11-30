import { DataSection } from '@/components/admin/sections/DataSection';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('adminNav', 'section.data');

export default function AdminDataPage() {
  return <DataSection />;
}
