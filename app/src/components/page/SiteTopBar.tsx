// SiteTopBar —— the one top bar of the visitor side: home, gate, notes and essays all wear it, so a
// visitor moving between them sees the same bar. Left: standmeet / handle · the current section
// (accent). Right: notes · essays · chat · theme · language — every entry point on every page.
//
// It answers only "whose site is this, which section am I in, where can I go"; the session belongs
// to the session strip (UX-80). flex-wrap: on a narrow screen the nav drops to a second line rather
// than overlapping the brand.

'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';

import { LocaleSwitch } from '@/components/page/LocaleSwitch';
import { useTheme } from '@/lib/page/use-theme';
import { useReadingTitle } from '@/lib/visitor/use-reading-title';

export type Section = 'home' | 'gate' | 'notes' | 'essays';

// NAV_CLS —— the look; sm-hit sits on each control itself, where the touch-target check reads it.
const NAV_CLS =
  'inline-flex items-center mono text-meta tracking-[0.14em] uppercase text-(--color-muted) '
  + 'hover:text-(--color-ink) transition-colors no-underline';
const NAV_LINK = `sm-hit ${NAV_CLS}`;

export function SiteTopBar({ handle, section }: { handle: string; section: Section }) {
  const t = useTranslations('visitor.wikiTopBar');
  return (
    <>
      {/* W17: the first Tab stop skips the bar, which repeats on every visitor page. The target is
          the point right after the bar, so it works on every page that wears it. */}
      <a href="#page-content" className="sm-skip-link sm-hit inline-flex items-center">{t('skip')}</a>
      {/* relative sm-z-raised: the language menu opens downward over the page; without its own
          stacking layer the content below took the clicks and no language could be picked. */}
      <header
        className="relative sm-z-raised flex flex-wrap items-center justify-between gap-x-6 gap-y-2 pt-4 pb-3 sm-bar-x border-b border-(--color-rule)"
        data-testid="wiki-topbar"
      >
        <Brand handle={handle} section={section} />
        <SiteNav chatHere={section === 'home'} />
      </header>
      {/* A landing point, not a control: no ring when the skip link moves focus here. */}
      <div id="page-content" tabIndex={-1} className="outline-none" />
    </>
  );
}

// SiteNav —— the bar's right cluster: notes · essays · chat · theme · language. The chat room's
// header renders the same cluster, so every visitor page keeps it in one order and place.
// chatHere —— the page wearing the bar IS the chat (the home): "chat" is kept so the cluster is the
// same everywhere, and says so with aria-current instead of being a link that goes nowhere.
export function SiteNav({ chatHere = false }: { chatHere?: boolean }) {
  const { dark, toggle } = useTheme();
  const t = useTranslations('visitor.wikiTopBar');
  return (
    // Phone: 16px gaps, so the five entries fit one row at 390 on every page (the chat room too).
    <nav aria-label={t('navLabel')} className="flex flex-wrap items-baseline gap-x-4 sm:gap-x-6 gap-y-2">
      <Link href="/wiki" className={NAV_LINK}>{t('wiki')}</Link>
      <Link href="/writings" className={NAV_LINK}>{t('writing')}</Link>
      <Link href="/" className={NAV_LINK} aria-current={chatHere ? 'page' : undefined}>{t('chat')}</Link>
      {/* W16: one visible name, the same as the admin's, and the state in aria-pressed. */}
      <button
        type="button"
        onClick={toggle}
        aria-pressed={dark}
        data-testid="wiki-theme-toggle"
        className={`sm-hit sm-pressed-mark ${NAV_CLS} bg-transparent border-0 cursor-pointer`}
      >
        {t('darkMode')}
      </button>
      <LocaleSwitch />
    </nav>
  );
}

// SECTION_LINK —— the current section's word and where it leads; home has none (the handle is it).
const SECTION_LINK: Record<Section, { key: 'wiki' | 'writing' | 'gate'; href: string } | null> = {
  home: null,
  gate: { key: 'gate', href: '/gate' },
  notes: { key: 'wiki', href: '/wiki' },
  essays: { key: 'writing', href: '/writings' },
};

function Brand({ handle, section }: { handle: string; section: Section }) {
  const t = useTranslations('visitor.wikiTopBar');
  const reading = useReadingTitle();
  const current = SECTION_LINK[section];
  return (
    <div className="mono text-meta tracking-[0.14em] uppercase flex flex-wrap items-baseline gap-x-3 gap-y-1 min-w-0">
      <Link href="/" className="sm-hit inline-flex items-center text-(--color-ink) no-underline">{t('brand')}</Link>
      <span className="text-(--color-faint)">/</span>
      <Link href="/" className="sm-hit inline-flex items-center text-(--color-muted) no-underline">{handle}</Link>
      {current === null ? null : (
        <>
          <span className="text-(--color-faint)">·</span>
          <Link href={current.href} className="sm-hit inline-flex items-center text-(--color-accent) no-underline">{t(current.key)}</Link>
        </>
      )}
      <ReadingTag reading={reading} />
    </div>
  );
}

// ReadingTag —— the entry being read (passed only by a reader page, not by an index).
function ReadingTag({ reading }: { reading?: string }) {
  return reading ? (
    // From 640 wide only: on a phone the bar wraps and this tag would land on its own line behind
    // a separator that separates nothing; the title is the page's own heading right below.
    <span className="hidden sm:inline-flex items-baseline gap-3 normal-case" data-testid="wiki-topbar-reading">
      <span className="text-(--color-faint)">·</span>
      <span className="text-(--color-muted) text-meta tracking-[0.06em] max-w-[24ch] truncate">
        {reading}
      </span>
    </span>
  ) : null;
}
