import { EmbedsSection } from '@/components/admin/sections/EmbedsSection';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('adminNav', 'section.embeds');

export default function AdminEmbedsPage() {
  return <EmbedsSection />;
}
