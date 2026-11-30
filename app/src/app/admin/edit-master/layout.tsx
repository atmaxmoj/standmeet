// edit-master/layout —— the editor's own title (page.tsx is a client component and cannot export
// metadata).

import type { ReactNode } from 'react';

import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('page', 'meta.title.editMaster');

export default function EditMasterLayout({ children }: { children: ReactNode }) {
  return children;
}
