import { SuppliersSection } from '@/components/admin/sections/SuppliersSection';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('adminNav', 'section.suppliers');

export default function AdminSuppliersPage() {
  return <SuppliersSection />;
}
