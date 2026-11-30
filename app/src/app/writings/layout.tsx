// The /writings shell —— the one reader shell (components/visitor/ReaderShell), with the essay tree,
// over the index and every essay. Mounted once here, so moving between essays keeps it still.

import type { ReactNode } from 'react';

import { ReaderShell } from '@/components/visitor/ReaderShell';
import { WritingTreeAside } from '@/components/writings/WritingTreeAside';

export default function WritingsLayout({ children }: { children: ReactNode }) {
  return <ReaderShell section="essays" tree={<WritingTreeAside />}>{children}</ReaderShell>;
}
