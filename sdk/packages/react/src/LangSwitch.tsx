// LangSwitch —— a visible place for the visitor to pick the language (owner 2026-10-04: "就像admin
// 那样给出lang switch button，但是这个button是个sdk，看看owner想不想用"). A page that renders it
// is bilingual: the choice is stored for the whole instance (visitor-lang.ts), the page declares it
// (<html lang>, which the widgets and the agent's answers follow), and usePageLang re-renders the
// page's own text. A page that leaves it out keeps its author's language.
//
//   <LangSwitch />                          English ↔ 简体中文
//   <LangSwitch langs={['en', 'zh', 'ja']} />
//   <LangSwitch onChange={() => router.refresh()} />   a host that renders on the server

'use client';

import { useEffect, useId, useRef, useState, type MouseEvent, type ReactElement, type RefObject } from 'react';

import { useT } from './i18n.js';
import { chooseLang } from './visitor-lang.js';

export const LANG_LABELS: Record<string, string> = {
  en: 'English', zh: '简体中文', 'zh-HK': '繁體中文（香港）', fr: 'Français', hi: 'हिन्दी',
  de: 'Deutsch', ja: '日本語', ko: '한국어', es: 'Español',
};

export interface LangSwitchProps {
  /** The languages this page offers, in menu order. Default: English and Simplified Chinese. */
  langs?: readonly string[];
  /** Called after the choice is stored, e.g. to re-render a server-rendered page. */
  onChange?: (lang: string) => void;
}

// The list is a popover (popover="auto" + popovertarget): the browser gives Esc, outside-click
// dismiss and focus return for free, which the old <details> did not.
// The options are links in a <nav>, like the app's LocaleSwitch (W23: one pattern for both). Each
// points at this same page (href=""): with script, a click stores the choice and the page
// re-renders in place; without it, the page simply reloads.
export function LangSwitch({ langs = ['en', 'zh'], onChange }: LangSwitchProps): ReactElement {
  const t = useT();
  const active = useDeclaredLang(langs);
  const pick = (lang: string) => {
    if (lang === active) return;
    chooseLang(lang);
    onChange?.(lang);
  };
  const options = langs.map((lang) => ({ lang, label: LANG_LABELS[lang] ?? lang, href: '', testId: `lang-opt-${lang}` }));
  return (
    <LangMenu
      active={active}
      activeLabel={LANG_LABELS[active] ?? active}
      options={options}
      ariaLabel={t('langSwitch')}
      onPick={pick}
    />
  );
}

export interface LangMenuOption {
  lang: string;
  label: string;
  /** Where the option goes. With `onPick` it is only the no-script fallback. */
  href: string;
  testId?: string;
}

export interface LangMenuProps {
  /** The language now in use; its option is marked current. */
  active: string;
  activeLabel: string;
  options: readonly LangMenuOption[];
  ariaLabel: string;
  /** The trigger sits in page content, so the list opens left-aligned under it. */
  start?: boolean;
  testId?: string;
  /** Called on a pick instead of following the link. The menu closes first. */
  onPick?: (lang: string) => void;
}

// LangMenu —— the switch's markup and popover behaviour, and the one owner of the sm-lang-switch*
// classes. LangSwitch stores the choice in place; the app's LocaleSwitch passes real links (a full
// load into /<locale>/…) and no onPick.
export function LangMenu(
  { active, activeLabel, options, ariaLabel, start = false, testId = 'lang-switch', onPick }: LangMenuProps,
): ReactElement {
  const menuId = useId();
  const wordsId = useId();
  const nameId = useId();
  const menuRef = useRef<HTMLElement | null>(null);
  // aria-expanded follows the popover's own toggle event (Esc and outside-click close it too), and
  // smc-g-menu draws ▾ / ▴ from it.
  const open = usePopoverOpen(menuRef);
  const pick = (e: MouseEvent<HTMLAnchorElement>, lang: string) => {
    if (onPick === undefined) return;
    e.preventDefault();
    menuRef.current?.hidePopover();
    onPick(lang);
  };
  return (
    <div className={start ? 'sm-lang-switch sm-lang-switch-start' : 'sm-lang-switch'} data-testid={testId}>
      {/* Named "<current language> <what this is>": the name starts with the visible word (the
          current language) and says it is the language switch, not only its value. The hidden span
          is read through aria-labelledby (hidden text is still used for a name). */}
      <button
        type="button" className="sm-lang-switch-current" popoverTarget={menuId} aria-expanded={open}
        aria-labelledby={`${wordsId} ${nameId}`}
      >
        <span id={wordsId} className="smc-g-menu">{activeLabel}</span>
        <span id={nameId} hidden>{ariaLabel}</span>
      </button>
      <nav id={menuId} ref={menuRef} popover="auto" className="sm-lang-switch-menu" aria-label={ariaLabel}>
        {options.map((o) => (
          <a
            key={o.lang}
            href={o.href}
            lang={o.lang}
            hrefLang={o.lang}
            data-testid={o.testId}
            aria-current={o.lang === active ? 'true' : undefined}
            className="sm-lang-switch-opt"
            onClick={(e) => pick(e, o.lang)}
          >
            {o.label}
          </a>
        ))}
      </nav>
    </div>
  );
}

// usePopoverOpen —— whether the popover is open, from its native `toggle` event. React 18 does not
// fire onToggle for popovers, and the SDK supports React ^18 || ^19, so the listener goes on the ref.
export function usePopoverOpen(ref: RefObject<HTMLElement | null>): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    const sync = () => setOpen(el?.matches(':popover-open') ?? false);
    el?.addEventListener('toggle', sync);
    return () => el?.removeEventListener('toggle', sync);
  }, [ref]);
  return open;
}

// useDeclaredLang —— the language the page declares now (<html lang>) among `langs`; the first one
// before mount (matches a prerender) and whenever the page declares something it doesn't offer.
function useDeclaredLang(langs: readonly string[]): string {
  // A page passes `langs` as a literal (a new array each render); key the effect on its content.
  const key = langs.join(',');
  const [lang, setLang] = useState(langs[0] ?? 'en');
  useEffect(() => {
    const offered = key.split(',');
    const read = () => {
      const declared = document.documentElement.lang;
      setLang(offered.includes(declared) ? declared : (offered[0] ?? 'en'));
    };
    read();
    const obs = new MutationObserver(read);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    return () => { obs.disconnect(); };
  }, [key]);
  return lang;
}
