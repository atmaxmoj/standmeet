// ReaderScrollKeeper —— mounts the scroll keeping of lib/ui/reader-scroll on the reader shell's
// one scrolling element, again for each article (the shell is a layout and outlives the page).

'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';

import { keepReaderScroll } from '@/lib/ui/reader-scroll';

export function ReaderScrollKeeper({ scrollerId }: { scrollerId: string }) {
  const pathname = usePathname();
  useEffect(() => keepReaderScroll(scrollerId), [pathname, scrollerId]);
  return null;
}
