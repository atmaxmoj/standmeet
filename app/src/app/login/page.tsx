// /login — owner sign-in entry. On success redirects to /<handle> (switch to
// /admin once admin lands).

import { AuthShell } from '@/components/auth/AuthShell';
import { LoginForm } from '@/components/auth/LoginForm';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('page', 'meta.title.login');

export default function LoginPage() {
  return (
    <AuthShell showOffers={false}>
      <LoginForm />
    </AuthShell>
  );
}
