import { PromptsSection } from '@/components/admin/sections/PromptsSection';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('adminNav', 'section.prompts');

export default function AdminPromptsPage() {
  return <PromptsSection />;
}
