import { ConversationsSection } from '@/components/admin/sections/ConversationsSection';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('adminNav', 'section.conversations');

export default function AdminConversationsPage() {
  return <ConversationsSection />;
}
