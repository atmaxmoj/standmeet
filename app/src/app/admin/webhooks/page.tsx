import { WebhooksSection } from '@/components/admin/sections/WebhooksSection';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('adminNav', 'section.webhooks');

export default function AdminWebhooksPage() {
  return <WebhooksSection />;
}
