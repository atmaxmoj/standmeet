// page-metadata —— a route's generateMetadata that sets only its own title, from one i18n key. The
// root layout's template (lib/page-title.ts) adds the owner's name. Server-only (getTranslations).
//
//   export const generateMetadata = titled('adminNav', 'section.raw');

import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

export function titled(namespace: string, key: string): () => Promise<Metadata> {
  return async () => {
    const t = await getTranslations(namespace);
    return { title: t(key) };
  };
}
