import { CodesSection } from '@/components/admin/sections/CodesSection';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('adminNav', 'section.codes');

export default function AdminCodesPage() {
  return <CodesSection />;
}
