import { ObsidianSection } from '@/components/admin/sections/ObsidianSection';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('adminNav', 'section.obsidian');

export default function AdminObsidianPage() {
  return <ObsidianSection />;
}
