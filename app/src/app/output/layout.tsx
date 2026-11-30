// The /output shell —— the one reader shell (components/visitor/ReaderShell). No index lists finished
// pieces (/writings lists essays), so it has no tree and the top bar names no section: home.

import type { ReactNode } from 'react';

import { ReaderShell } from '@/components/visitor/ReaderShell';

export default function OutputLayout({ children }: { children: ReactNode }) {
  return <ReaderShell section="home">{children}</ReaderShell>;
}
