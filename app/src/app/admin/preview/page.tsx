import { PreviewSection } from '@/components/admin/sections/PreviewSection';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('adminNav', 'section.preview');

export default function AdminPreviewPage() {
  return <PreviewSection />;
}
