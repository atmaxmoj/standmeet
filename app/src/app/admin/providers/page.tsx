import { ProvidersSection } from '@/components/admin/sections/ProvidersSection';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('adminNav', 'section.providers');

export default function AdminProvidersPage() {
  return <ProvidersSection />;
}
