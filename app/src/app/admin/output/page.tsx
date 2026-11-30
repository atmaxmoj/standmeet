import { OutputSection } from '@/components/admin/sections/OutputSection';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('adminNav', 'section.output');

export default function AdminOutputPage() {
  return <OutputSection />;
}
