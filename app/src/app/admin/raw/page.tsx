// /admin/raw — the "raw dump" list the owner pushes in via MCP.

import { RawSection } from '@/components/admin/sections/RawSection';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('adminNav', 'section.raw');

export default function AdminRawPage() {
  return <RawSection />;
}
