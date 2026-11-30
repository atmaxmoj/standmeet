// /recover — #100 account recovery. Owner uses the recovery phrase to sign back in when locked out.

import { AuthShell } from '@/components/auth/AuthShell';
import { RecoverForm } from '@/components/auth/RecoverForm';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('page', 'meta.title.recover');

export default function RecoverPage() {
  return (
    <AuthShell>
      <RecoverForm />
    </AuthShell>
  );
}
