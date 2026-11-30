import { AccountSection } from '@/components/admin/sections/AccountSection';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('adminNav', 'section.account');

export default function AdminAccountPage() {
  return <AccountSection />;
}
