import { WritingRulesSection } from '@/components/admin/sections/WritingRulesSection';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('adminNav', 'section.rules');

export default function AdminWritingRulesPage() {
  return <WritingRulesSection />;
}
