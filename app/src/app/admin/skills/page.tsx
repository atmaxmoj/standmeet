import { SkillsSection } from '@/components/admin/sections/SkillsSection';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('adminNav', 'section.skills');

export default function AdminSkillsPage() {
  return <SkillsSection />;
}
