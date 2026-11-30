import { ScreenAssistantSection } from '@/components/admin/sections/ScreenAssistantSection';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('adminNav', 'section.screen-assistant');

export default function AdminScreenAssistantPage() {
  return <ScreenAssistantSection />;
}
