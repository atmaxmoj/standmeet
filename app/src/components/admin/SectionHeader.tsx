// SectionHeader —— the heading block for every admin section.
// design version: kicker (mono uppercase) + title (serif large) + optional count + optional
// action.
//
// The title prop **doesn't accept a string, it accepts a slug**: what a section is called is
// decided by the sidebar's `NAV_GROUPS` (F-N-3). When titles were hand-written, 24 of 26
// sections copied the label exactly and 2 copied it wrong — and those two wrong copies
// (`landing page`->`page` / `microsites`->`pages`) were exactly the defect of "two names that
// differ by only a plural". Now they're not two strings chasing each other, they're one.

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';

import { groupMessageKey, groupOf, navMessageKey, type AdminSlug, type NavGroup } from '@/lib/admin/nav';

type Props = {
  slug: AdminSlug;
  // kicker —— IGNORED. The kicker is the sidebar group's name, derived from the slug (one source:
  // lib/admin/nav groupOf). Hand-written kickers disagreed with the sidebar ("WHO GETS IN" over
  // "your pages" sections). The prop stays optional so callers still compile; drop it from callers.
  kicker?: string;
  subtitle?: string;
  count?: ReactNode;
  // action —— the section's create/primary control(s). Give each button HEADER_ACTION_CLS, so every
  // header's button has one height. On a phone a single button moves to the right end of the bottom
  // section bar (thumb zone); a group of two or more wraps under the title as one row
  // (grid-shell.css .sm-section-top).
  action?: ReactNode;
};

// HEADER_ACTION_CLS —— the one class for a button in SectionHeader's action slot.
export const HEADER_ACTION_CLS = 'sm-btn sm-btn-solid';

export function SectionHeader(props: Props) {
  const nav = useTranslations('adminNav');
  return (
    <div
      data-testid="section-header"
      // One row: the title block takes the rest (flex-1 min-w-0, so its words wrap inside it), and a
      // single action stays top-right. Below 640px a single button moves to the bottom bar, and a
      // group of two or more actions wraps under the title as a whole (sm-section-top,
      // grid-shell.css), or it squeezed the title to ~65px.
      // items-start, not items-baseline: aligning to the button's baseline moved the whole header
      // 8–10px down on sections that have an action.
      // The class is not named sm-section-head*: check-one-section-heading reads any sm-section-h
      // prefix as a bypass of AdminSectionHead.
      className="sm-section-top flex flex-nowrap items-start justify-between border-b border-(--color-rule) pb-4 mb-6 gap-x-6"
    >
      <SectionHeaderTitle
        title={nav(navMessageKey(props.slug))}
        kicker={KICKER[String(groupOf(props.slug).items.length > 1)]!(groupOf(props.slug), nav)}
        subtitle={props.subtitle}
        count={props.count}
      />
      <SectionHeaderAction action={props.action} />
    </div>
  );
}

// KICKER —— the group's name over its sections. A group of one section (today) is named by its
// title already, so it has no kicker.
const KICKER: Record<string, (g: NavGroup, nav: (key: string) => string) => string | undefined> = {
  true: (g, nav) => nav(groupMessageKey(g.id)),
  false: () => undefined,
};

function SectionHeaderTitle(props: {
  title: string; kicker?: string; subtitle?: string; count?: ReactNode;
}) {
  return (
    <div className="flex-1 min-w-0">
      <SectionKicker text={props.kicker} />
      <SectionTitleLine title={props.title} count={props.count} />
      <SectionSubtitle text={props.subtitle} />
    </div>
  );
}

function SectionTitleLine({ title, count }: { title: string; count?: ReactNode }) {
  return (
    <h1 className="font-serif text-(--color-ink) text-display tracking-[-0.018em]">
      {/* The title gets its own testid: in the header's text layer, kicker comes before it and
          count comes after, so slicing text to extract the title would break a title like
          `api · mcp` that already contains a separator (F-N-3's guard reads this testid). */}
      <span data-testid="section-title">{title}</span>
      {/* real space so the a11y/text layer reads "raw · 50", not "raw· 50" (UX-12) */}
      {' '}
      <SectionCount count={count} />
    </h1>
  );
}

// The count **gets its own line** on narrow screens. Running inline after the 32px serif title,
// something like `suppliers · calendar · mail live · upload your own` would scatter into three
// or four ragged lines, reading as if the title itself had broken. Given a full line of its own,
// it's metadata that reads as one line.
function SectionCount({ count }: { count?: ReactNode }) {
  return count != null
    ? (
      <span className="text-(--color-faint) mono text-small tracking-[0.1em] ml-3 max-sm:block max-sm:ml-0 max-sm:mt-2">
        · {count}
      </span>
    )
    : null;
}

// KICKER_CLS —— the kicker's one look; the dashboard's head reads it too.
export const KICKER_CLS = 'mono text-meta tracking-[0.14em] uppercase text-(--color-muted)';

function SectionKicker({ text }: { text?: string }) {
  return text
    ? <div className={`${KICKER_CLS} mb-2`}>{text}</div>
    : null;
}

function SectionSubtitle({ text }: { text?: string }) {
  return text ? <p className="mono text-meta text-(--color-muted) mt-2">{text}</p> : null;
}

function SectionHeaderAction({ action }: { action?: ReactNode }) {
  return action ? <div className="sm-section-action shrink-0">{action}</div> : null;
}
