// LocaleSwitch — the UI-language switcher (top-right of the visitor top bar). Distinct from
// visitor/LanguageSwitch, which picks a NOTE's content language (`?lang=`); this picks the
// language of the interface chrome.
//
// A compact popover (the current language as the trigger; the full list opens on click) so it
// scales past a couple of languages without overflowing the bar. Each option is a plain
// anchor with hrefLang — a FULL document load, not a next/link soft nav — to `/<locale>/<current-path>`.
// Why hard nav: soft-navigating to a middleware-rewritten `/<locale>` prefix changes the URL and
// sets the cookie, but leaves the already-rendered (client-boundary) message catalog in the OLD
// language — so the visible interface wouldn't change until a later reload ("I clicked 中文 and
// nothing happened"). A hard load re-renders the whole page in the new locale immediately. The
// middleware reads the prefix, renders that language, and sets the NEXT_LOCALE cookie so the choice
// persists; the language is shareable in the URL — a `/ja/gate` link opens in Japanese for whoever
// follows it.

'use client';

import { usePathname } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { LangMenu } from '@standmeet/sdk';

import { LOCALES, LOCALE_LABELS, isLocale, type Locale } from '@/i18n/locales';

// unprefixed — drop a leading /<locale> so we can re-prefix with the target locale cleanly.
// usePathname may report either the browser path (/ja/gate) or the middleware-rewritten one
// (/gate); stripping a present prefix handles both.
function unprefixed(pathname: string): string {
  const first = pathname.split('/')[1];
  return isLocale(first) ? (pathname.slice(first.length + 1) || '/') : pathname;
}

// `start`: the trigger sits in a page's content (Account), so its list opens left-aligned under it;
// the top bars keep the default right alignment.
export function LocaleSwitch({ start = false }: { start?: boolean }) {
  const active = useActiveLocale();
  const base = unprefixed(usePathname());
  const t = useTranslations('visitor.wikiTopBar');
  // The SDK's LangMenu: one look and one popover behaviour for both switches, and the sm-lang-switch*
  // classes stay inside the SDK. Its options are plain <a> links (hard nav, no onPick): next/link
  // left the visible language unchanged on click (see the file header), and <a> does not prefetch,
  // so showing the switcher can't silently flip the reader's language.
  const options = LOCALES.map((loc) => ({
    lang: loc,
    label: LOCALE_LABELS[loc],
    href: `/${loc}${base === '/' ? '' : base}`,
    testId: `locale-opt-${loc}`,
  }));
  return (
    <LangMenu
      testId="locale-switch"
      start={start}
      active={active}
      activeLabel={LOCALE_LABELS[active]}
      options={options}
      ariaLabel={t('language')}
    />
  );
}

function useActiveLocale(): Locale {
  const raw = useLocale();
  return isLocale(raw) ? raw : 'en';
}
