// Root layout — global fonts (Newsreader + JetBrains Mono) + global CSS.
//
// Fonts are self-hosted via next/font, avoiding a Google CDN fetch in docker / CI
// that would slow the build; also privacy-friendly. Georgia / ui-monospace as fallback.

import type { ReactNode } from 'react';
import type { Metadata } from 'next';
import { Newsreader, JetBrains_Mono } from 'next/font/google';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getTranslations } from 'next-intl/server';
import { ChatLangProvider } from '@standmeet/sdk';

import '@/app/globals.css';
import { ThemeSync } from '@/components/page/ThemeSync';
import { fetchInstance, type InstanceInfo } from '@/lib/api/instance';
import { askMeta } from '@/lib/visitor/ask-tier';
import { titleTemplate } from '@/lib/page-title';
import { siteCardURL, siteOrigin } from '@/lib/share-card';
import { ToastProvider, Toaster } from '@/lib/ui/toast';

const newsreader = Newsreader({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600'],
  display: 'swap',
  variable: '--font-newsreader',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  display: 'swap',
  variable: '--font-jetbrains-mono',
});

// generateMetadata —— every page's <title> names whose site it is: "<page> — <owner>", and the
// owner's name alone where a page sets none. A crawler searching for the owner's name found only
// "StandMeet" and bare slugs before (2026-09-30). Degrades to "StandMeet" if the instance can't be read.
// Every page shares as a large card: the site's card unless the page draws its own (a writing).
// `other` —— who can ask with no code (lib/visitor/ask-tier.ts), emitted once here for every page:
// the metas the SDK chat reads, and the ones the home, the notes, the essays and the gate read too.
// A served microsite gets its own from the backend; no page below sets `other`, so these hold.
export async function generateMetadata(): Promise<Metadata> {
  const instance = await readInstance();
  const name = instance.name || 'StandMeet';
  const card = siteCardURL(await siteOrigin());
  const t = await getTranslations('page.meta');
  return {
    title: { template: titleTemplate(name), default: name },
    // The name a client view puts in its own title (lib/use-document-title.ts).
    applicationName: name,
    description: t('description'),
    openGraph: { images: [{ url: card, width: 1200, height: 630 }] },
    twitter: { card: 'summary_large_image', images: [card] },
    other: askMeta(instance.public_chat),
  };
}

// readInstance —— degrades to an empty instance (name '', no public chat) if it can't be read.
async function readInstance(): Promise<Pick<InstanceInfo, 'name' | 'public_chat'>> {
  try {
    return await fetchInstance();
  } catch {
    return { name: '', public_chat: '' };
  }
}

// THEME_BOOT_SCRIPT —— runs in <head> before first paint, so a dark reader never sees a cream
// flash while use-theme waits for hydration. Same rule as use-theme: the stored choice
// ('standmeet-dark' = '1' | '0', lib/page/use-theme.ts STORAGE_KEY), else the system setting.
const THEME_BOOT_SCRIPT = `try{var s=localStorage.getItem('standmeet-dark');`
  + `var d=s==='1'||(s!=='0'&&matchMedia('(prefers-color-scheme: dark)').matches);`
  + `var c=document.documentElement.classList;c.toggle('dark',d);c.toggle('light',!d)}catch(e){}`
  // A visitor who already answered the consent banner never sees it: the server renders it (it
  // cannot read localStorage), and without this it vanished at hydration and the page jumped up.
  // Same rule as lib/monitor/consent.ts readConsent (key 'sm_consent'); CSS in grid-public.css.
  + `try{var v=localStorage.getItem('sm_consent');`
  + `if(v==='accepted'||v==='declined')document.documentElement.classList.add('sm-consented')}catch(e){}`
  // The reader chat's width as this reader left it (lib/visitor/use-chat-width.ts, key 'standmeet-chat-w').
  + `try{var w=localStorage.getItem('standmeet-chat-w');`
  + `if(/^[0-9]+$/.test(w))document.documentElement.style.setProperty('--sm-chat-w',w+'px')}catch(e){}`;

// RootLayout — async: locale comes from next-intl's request config (currently always 'en').
// `<html lang>` follows it instead of being hardcoded — hardcoding it would add one more
// place to remember when a second language is added.
export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  return (
    // suppressHydrationWarning: THEME_BOOT_SCRIPT adds .dark/.light to <html> before React hydrates.
    <html lang={locale} className={`${newsreader.variable} ${jetbrainsMono.variable}`} suppressHydrationWarning>
      <head>
        <meta name="color-scheme" content="light dark" />
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body>
        <NextIntlClientProvider>
          {/* The chat (from @standmeet/sdk) speaks the page's locale too. */}
          <ChatLangProvider lang={locale}>
          <ToastProvider>
            {/* Dark/light mounts here, present on every surface, */}
            {/* so nobody has to remember it (UX-94). */}
            <ThemeSync />
            {children}
            <Toaster />
          </ToastProvider>
          </ChatLangProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
