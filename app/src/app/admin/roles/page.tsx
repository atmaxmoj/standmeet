import { RolesSection } from '@/components/admin/sections/RolesSection';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('adminNav', 'section.roles');

export default function AdminRolesPage() {
  return <RolesSection />;
}
