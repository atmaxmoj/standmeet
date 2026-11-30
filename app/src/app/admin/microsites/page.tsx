import { MicrositesSection } from '@/components/admin/sections/MicrositesSection';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('adminNav', 'section.microsites');

export default function AdminMicrositesPage() {
  return <MicrositesSection />;
}
