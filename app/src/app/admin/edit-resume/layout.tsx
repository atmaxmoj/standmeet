// edit-resume/layout —— the editor's own title (page.tsx is a client component and cannot export
// metadata).

import type { ReactNode } from 'react';

import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('page', 'meta.title.editResume');

export default function EditResumeLayout({ children }: { children: ReactNode }) {
  return children;
}
