// nav —— every admin section's identity (its slug + which group it sits in), written once here.
//
// The display NAME is deliberately NOT here: it lives in the message catalog
// (adminNav.section.<slug> / adminNav.group.<id>). The sidebar label and the big heading behind the
// door both read it through t(), so they stay translated and can never disagree (F-N-3 — one source,
// resolved the same way in both places). nav.ts carries structure, never display strings: there is
// nothing here to forget to translate, which is exactly why the untranslated sidebar happened when
// the names lived here as literals.

export type AdminSlug =
  | 'raw' | 'wiki' | 'subjectivity' | 'output' | 'conversations' | 'codes' | 'requests'
  | 'suppliers' | 'microsites' | 'api-mcp' | 'providers' | 'account'
  | 'skills' | 'writings' | 'posts' | 'trash' | 'drafts' | 'applications' | 'screen-assistant'
  | 'dashboard' | 'sources' | 'listings' | 'system'
  | 'preview' | 'obsidian' | 'embeds' | 'assets' | 'data'
  | 'roles' | 'prompts' | 'ip-bans' | 'monitor' | 'tasks' | 'webhooks' | 'notify' | 'blocks'
  | 'blockMap' | 'advanced' | 'rules';

// The groups are the things an owner comes here to do, in their words, plus the job-search
// extension. A section's group is the answer to "what does this act on": what I wrote (corpus), who
// gets in (doors), where visitors land (pages), who came (visits), wiring and the machine (settings).
export type NavGroupID = 'today' | 'corpus' | 'doors' | 'pages' | 'visits' | 'settings' | 'jobs';

// AdvancedSubID —— the labelled sub-groups inside a long "more" disclosure (settings has ten), so
// the owner picks one of three kinds first, then one of three or four sections.
export type AdvancedSubID = 'behaviour' | 'connections' | 'server';
export const ADVANCED_SUBS: readonly AdvancedSubID[] = ['behaviour', 'connections', 'server'];

export interface SectionDef {
  slug: AdminSlug;
  badgeTestId?: string;
  // advanced —— a section an owner can leave alone and the page still works. The sidebar keeps these
  // behind one "advanced" disclosure inside their group.
  advanced?: boolean;
  // sub —— which labelled sub-group of the disclosure it sits in. None = above the sub-groups.
  sub?: AdvancedSubID;
}

export interface NavGroup {
  id: NavGroupID;
  items: readonly SectionDef[];
}

export const NAV_GROUPS: readonly NavGroup[] = [
  { id: 'today', items: [{ slug: 'dashboard' }] },
  {
    // corpus —— what the owner wrote. wiki first: it is what a visitor's AI answers from. raw is the
    // inbox that feeds it. subjectivity is read-only here (its write path is the owner's AI client).
    id: 'corpus',
    items: [
      { slug: 'wiki' },
      { slug: 'raw', badgeTestId: 'badge-raw' },
      { slug: 'writings' },
      // trash —— where a delete of any genre waits 90 days, and the way back.
      { slug: 'trash' },
      // The kinds a newcomer does not start with sit behind "more" (eight names at once was the
      // first thing a newcomer stumbled on in review, 2026-11-25).
      { slug: 'posts', advanced: true },
      { slug: 'output', advanced: true },
      { slug: 'subjectivity', advanced: true },
      { slug: 'assets', advanced: true },
      // rules —— what the instance checks on each write to the corpus. With what the owner wrote,
      // because it acts on that; behind "more", because the corpus works with no rule at all.
      { slug: 'rules', advanced: true },
    ],
  },
  {
    // doors —— who gets in: the public link and the codes, the people asking for a code.
    id: 'doors',
    items: [
      { slug: 'codes' },
      { slug: 'requests', badgeTestId: 'badge-requests' },
    ],
  },
  {
    // pages —— where visitors land: the pages, their data, the same chat on someone else's site,
    // and the owner's look at it all as a visitor.
    id: 'pages',
    items: [
      { slug: 'microsites' },
      { slug: 'data' },
      { slug: 'embeds' },
      { slug: 'preview' },
    ],
  },
  {
    // visits —— who came and what they asked. monitor answers "did anyone come"; notify is the same
    // events sent to the owner.
    id: 'visits',
    items: [{ slug: 'conversations' }, { slug: 'monitor' }, { slug: 'notify' }],
  },
  {
    // settings —— wiring, the machine, the account. The four an owner needs sit in the open; the rest
    // are advanced: the page keeps working if nobody ever opens them.
    id: 'settings',
    items: [
      { slug: 'providers' }, { slug: 'api-mcp' }, { slug: 'suppliers' }, { slug: 'account' },
      // The first advanced item is the overview: one line per section saying what it is for.
      { slug: 'advanced', advanced: true },
      // how your AI behaves
      { slug: 'roles', advanced: true, sub: 'behaviour' }, { slug: 'prompts', advanced: true, sub: 'behaviour' },
      { slug: 'skills', advanced: true, sub: 'behaviour' }, { slug: 'blocks', advanced: true, sub: 'behaviour' },
      { slug: 'blockMap', advanced: true, sub: 'behaviour' },
      // connections
      { slug: 'webhooks', advanced: true, sub: 'connections' }, { slug: 'obsidian', advanced: true, sub: 'connections' },
      // the server
      { slug: 'tasks', advanced: true, sub: 'server' }, { slug: 'ip-bans', advanced: true, sub: 'server' },
      { slug: 'system', advanced: true, sub: 'server' },
    ],
  },
  {
    // jobs —— the job-search extension. Its own group, last, because the product works without it.
    id: 'jobs',
    items: [
      { slug: 'sources' },
      { slug: 'listings', badgeTestId: 'badge-listings' },
      { slug: 'drafts' },
      { slug: 'applications' },
      // screen-assistant —— the desktop cue app's live cards, readable on a phone during an interview.
      { slug: 'screen-assistant' },
    ],
  },
];

// ADMIN_SLUGS —— the slugs the sidebar renders, computed from NAV_GROUPS (one source; adding a
// section here makes the path→section mapping recognize it automatically — F-N-1).
export const ADMIN_SLUGS: readonly AdminSlug[] =
  NAV_GROUPS.flatMap((g) => g.items.map((i) => i.slug));

// groupOf —— the group a section sits in. The sidebar opens the active section's group.
export function groupOf(slug: AdminSlug): NavGroup {
  return NAV_GROUPS.find((g) => g.items.some((i) => i.slug === slug)) ?? NAV_GROUPS[0]!;
}

// navMessageKey / groupMessageKey —— the catalog key (within the `adminNav` namespace) a section /
// group resolves its display name from. Kept next to the slugs the keys are built from, so a new
// section's key shape is obvious. Dynamic in t(), so check-i18n-keys enforces them via locale
// parity (every locale mirrors en) rather than per-call resolution.
export function navMessageKey(slug: AdminSlug): string {
  return `section.${slug}`;
}
export function groupMessageKey(id: NavGroupID): string {
  return `group.${id}`;
}
export function subMessageKey(id: AdvancedSubID): string {
  return `sub.${id}`;
}
