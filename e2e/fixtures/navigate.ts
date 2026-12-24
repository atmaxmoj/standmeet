// navigate.ts —— page navigation helper (shared across specs).
//
// An eslint rule confines page.goto to helper/, so specs don't teleport inside the
// test body. This centralizes all goto calls, and specs use semantic functions.
//
// v1 is a single-owner instance —— the public page hangs directly off root /, with
// no handle in the URL.

import { type Locator, type Page } from '@playwright/test';

const APP_BASE = process.env['APP_BASE_URL'] ?? 'http://localhost:38127';

// SESSION_OPEN_TIMEOUT_MS —— the patience for waiting on /sessions 200; it must be
// **greater than the server's own budget for dialing the plugins** (20s, see
// `plugin dial ... budget=20s`). This once read 15s —— shorter than the server's
// budget, so a legitimate cold start (measured at 21.8s: three sandboxes'
// first-time spawn+initialize) could never be reached.
//
// And the consequence isn't just "this case went red": the client gives up → the
// browser closes → the request is aborted → the server's three dials receive
// `parent-canceled(caller gave up first)` → the session **opens anyway**, just with
// every block "hidden from this session". So the failure message points at the
// session not opening, while the truth is we cut it off ourselves.
const SESSION_OPEN_TIMEOUT_MS = 30_000;

// goto —— any relative path (including a query). eslint confines page.goto to
// helper/. Now internal to this file: specs no longer teleport via a bare `goto`
// (that generic form is the one the no-goto-teleport rule phases out); they call the
// semantic helpers below (openReader / openGate / gotoAdminSection), which route
// through this. The caller passes things like "/setup?t=xxx", "/login", "/alice".
//
// **Wait for `load` —— don't switch it to `domcontentloaded`.** I changed it once to
// fix a timeout, and that change **hides a real defect**: `role-waypoints-admin`'s
// 0-width input (F-A-43) only happens after the web fonts have actually finished
// loading —— that is, **the moment a real person sees it**. After switching to
// domcontentloaded, what got measured was the layout under fallback fonts, four
// cases went green, and the defect was still on the page. A real person always
// looks at the page after load; the criterion has to stand there too.
async function goto(page: Page, path: string): Promise<void> {
  // Pre-consent to tracking. Tracking is opt-in now (a GDPR banner gates the beacon), and a spec
  // driving a visitor page through this helper is measuring a CONSENTING visitor — a returning one
  // who accepted before carries exactly this localStorage. The banner's own accept/decline
  // behaviour is proven separately (monitor-consent-banner.spec.ts, which uses its own opener and
  // does NOT go through here). Harmless on admin/gate pages, which mount no tracker.
  await page.addInitScript(() => {
    try {
      window.localStorage.setItem('sm_consent', 'accepted');
    } catch {
      // storage blocked — the page falls back to 'unset'; only tracking specs care, and they run
      // in normal contexts where this succeeds.
    }
  });
  const url = path.startsWith('/') ? `${APP_BASE}${path}` : `${APP_BASE}/${path}`;
  await page.goto(url);
}

// gotoUnhydrated —— navigate and stop at the **server HTML**: don't wait for `load`.
//
// For the one kind of spec that drives a page BEFORE React attaches (the caller holds
// the `_next/static/chunks` requests to keep hydration from starting). `load` can never
// fire while those are held, so the normal `goto` above would time out before the spec
// got to touch anything. Everything else must keep using `goto` — see its note on why
// `load` is the moment a real person looks at the page.
export async function gotoUnhydrated(page: Page, path: string): Promise<void> {
  await page.goto(`${APP_BASE}${path.startsWith('/') ? path : `/${path}`}`, {
    waitUntil: 'commit',
  });
}

// gotoOnHost —— the same instance, opened from a different **origin** (F-D-14).
//
// The browser treats `localhost` / `127.0.0.1` as a secure context; other hostnames
// over http are not. And a real visitor and the owner necessarily open this
// instance from another machine —— so some behaviors **only hold on a non-localhost
// origin**, which the default baseURL can't drive. The host is pointed back at this
// machine by the caller via `--host-resolver-rules`.
export async function gotoOnHost(page: Page, host: string, path: string): Promise<void> {
  const base = APP_BASE.replace(/\/\/[^:/]+/, `//${host}`);
  await page.goto(`${base}${path.startsWith('/') ? path : `/${path}`}`);
}

// enterCodeSession —— get a code session via the `?code=` entry.
//
// After defer-issue, /sessions isn't sent at scan time but when the name picker
// **picks a name (or skips)**. So the entry sequence is fixed: goto → name picker
// appears → fill + submit a name (or skip) → wait for /sessions 200. A string name =
// use that name (a named member); omitted = skip (anonymous).
export async function enterCodeSession(
  page: Page, code: string, name?: string,
): Promise<void> {
  await goto(page, `/?code=${code}`);
  // Only wait for 200, but **record the non-200s along the way**. Only accepting 200
  // as the wait condition is right (the session is only "in" once it's built), but it
  // filters out the real cause: when the backend keeps returning 401 / 429, the
  // timeout message only says "no response", so a clear rejection disguises itself as
  // a hang. That's exactly what happened in the 2026-08-02 full run —— the backend
  // returned 10×401 + 15×429 within 4 seconds, and not one status code showed in the
  // failure message.
  const seen: number[] = [];
  const note = (r: { url: () => string; status: () => number }) => {
    if (r.url().endsWith('/api/v1/sessions') && r.status() !== 200) seen.push(r.status());
  };
  page.on('response', note);
  const session = page.waitForResponse(
    (r) => r.url().endsWith('/api/v1/sessions') && r.status() === 200,
    { timeout: SESSION_OPEN_TIMEOUT_MS },
  );
  await submitVisitorName(page, name);
  try {
    await session;
  } catch (e) {
    const detail = seen.length > 0 ? ` — backend answered ${seen.join(',')}` : ' — no response at all';
    throw new Error(`enterCodeSession(${code}): no 200 from /api/v1/sessions${detail}`, { cause: e });
  } finally {
    page.off('response', note);
  }
}

// submitVisitorName —— the name picker: with a name, fill + submit; without one, skip. But presenting
// a code while already in a session for a DIFFERENT code auto-switches — no name form, just a brief
// "switching" notice, then it navigates — so there is nothing to fill; enterCodeSession's own
// /sessions wait catches the issued session. Fill ONLY when the name form is actually present (the
// switching notice is transient, so keying off it races the navigation — key off the form instead).
async function submitVisitorName(page: Page, name?: string): Promise<void> {
  const input = page.getByTestId('visitor-name-input');
  const switching = page.getByTestId('visitor-code-switching');
  await input.or(switching).first().waitFor({ state: 'visible', timeout: 15_000 }).catch(() => {});
  if (!(await input.isVisible().catch(() => false))) return; // a switch: no form to fill
  if (name === undefined || name === '') {
    await page.getByTestId('visitor-name-skip').click();
    return;
  }
  await input.fill(name);
  await page.getByTestId('visitor-name-submit').click();
}

// BLOCKS_SECTION —— the admin section that holds the block list.
//
// It is still called `suppliers` in the sidebar: `docs/design/plugin/frontend.md`
// merges the supplier panel, the block panel and the per-block config route into
// **one** block screen, and that rename is the frontend workstream's. The block specs
// name the section through this constant so the rename is one line here rather than a
// sweep over fourteen call sites — and so the read "is this spec red because the
// feature is missing, or because it walked into the wrong screen?" has one answer.
export const BLOCKS_SECTION = 'blocks';

// NAV_GROUP_OF / NAV_ADVANCED —— where each section sits in the sidebar. A mirror of
// `app/src/lib/admin/nav.ts` (NAV_GROUPS), which is the source: a section added or moved there
// must be added or moved here, or `gotoAdminSection` throws on it by name.
const NAV_GROUP_OF: Record<string, string> = {
  dashboard: 'today',
  wiki: 'corpus', raw: 'corpus', writings: 'corpus', posts: 'corpus', output: 'corpus',
  subjectivity: 'corpus', assets: 'corpus', trash: 'corpus', rules: 'corpus',
  codes: 'doors', requests: 'doors', microsites: 'pages', data: 'pages', embeds: 'pages', preview: 'pages',
  conversations: 'visits', monitor: 'visits', notify: 'visits',
  providers: 'settings', 'api-mcp': 'settings', suppliers: 'settings', account: 'settings',
  roles: 'settings', prompts: 'settings', skills: 'settings', blocks: 'settings', blockMap: 'settings',
  webhooks: 'settings', tasks: 'settings', 'ip-bans': 'settings', obsidian: 'settings', system: 'settings',
  sources: 'jobs', listings: 'jobs', drafts: 'jobs', applications: 'jobs', 'screen-assistant': 'jobs',
};
const NAV_ADVANCED = new Set([
  'posts', 'output', 'subjectivity', 'assets', 'advanced', 'rules',
  'roles', 'prompts', 'skills', 'blocks', 'blockMap', 'webhooks', 'tasks', 'ip-bans', 'obsidian', 'system',
]);

// revealAdminNavItem —— bring a section's sidebar item into view the way a person does, and return
// it. The sidebar lists only the sections of the group the owner is in, and a group's advanced
// sections sit behind one "advanced" disclosure. So: if the item is not showing, click its group's
// head (that opens the group, landing on its first section), then open the disclosure when the
// section is an advanced one. A spec that asserts on a sidebar item calls this first.
// adminNavPlace —— where a section sits: its group, the group's first section (where the group's
// head leads), whether it is behind the advanced disclosure, and whether it is its group's only
// section (then the group's head IS its entry: the sidebar lists no item under it).
export function adminNavPlace(slug: string): { group: string; first: string; advanced: boolean; solo: boolean } {
  const group = NAV_GROUP_OF[slug];
  if (group === undefined) throw new Error(`adminNavPlace: "${slug}" is not in NAV_GROUP_OF (mirror of nav.ts)`);
  const members = Object.keys(NAV_GROUP_OF).filter((s) => NAV_GROUP_OF[s] === group);
  return { group, first: members[0]!, advanced: NAV_ADVANCED.has(slug), solo: members.length === 1 };
}

// ADMIN_NAV_SLUGS —— every section the sidebar can reach, in sidebar order.
export const ADMIN_NAV_SLUGS: readonly string[] = Object.keys(NAV_GROUP_OF);

export async function revealAdminNavItem(page: Page, slug: string): Promise<Locator> {
  const place = adminNavPlace(slug);
  const head = page.getByTestId(`admin-nav-group-${place.group}`);
  if (place.solo) return head;
  const item = page.getByTestId(`admin-nav-${slug}`);
  if (await item.isVisible()) return item;
  await head.click();
  if (place.advanced && !(await item.isVisible())) {
    // The disclosure, not the settings item "what these are" (slug `advanced`, same testid).
    await page.locator('details[data-testid="admin-nav-advanced"] > summary').click();
  }
  await item.waitFor({ state: 'visible', timeout: 10_000 });
  return item;
}

// gotoAdminSection —— reach a section through the admin sidebar: open its group (and the advanced
// disclosure) when its item is not showing, then click the item.
// Matched by testid (data-testid="admin-nav-<slug>"), unaffected by design changing
// the label / reordering the sidebar.
export async function gotoAdminSection(page: Page, slug: string): Promise<void> {
  await (await revealAdminNavItem(page, slug)).click();
  // Wait for the URL to actually land, don't just click the link and move on.
  // Previously most tests looked for something specific to the target page as their
  // first step (which waits on its own), so this gap stayed hidden. After the landing
  // page changed from /admin/page to /admin/dashboard, **every** gotoAdminSection
  // starts on the dashboard —— and the dashboard's h1 ("dashboard · last refresh ·
  // now") is an immediately-visible level-1 heading, so any "click raw then assert
  // h1" case would grab the **old page**'s jumped-the-gun h1 (that's how UX-12 went red).
  await page.waitForURL(`**/admin/${slug}`, { timeout: 10_000 });
}

// reloadAdminSection —— a **full-page reload** of /admin/<slug>, rather than
// clicking the sidebar.
//
// The two observe different things: `gotoAdminSection` is a client-side transition,
// and a cache that's already ready in the store isn't refetched, so "what happens
// when the mount-time fetch fails" can't be triggered at all —— that's how F-N-2's
// first guard went green on unfixed code, green because the fault was never
// injected. What the owner hits is exactly this reload scene: the server went down,
// he refreshes, or opens a fresh tab the next day.
export async function reloadAdminSection(page: Page, slug: string): Promise<void> {
  await page.goto(`/admin/${slug}`);
}

// openReader —— a visitor opens a public reader page by its shareable link (/wiki, /writings,
// /output, or a microsite /p/…). A reader page's entry point IS its link: a visitor arrives with the
// URL and there is no in-product click path to it, so this navigates straight there — a named
// semantic function, which is what specs are meant to use instead of the raw goto teleport.
export async function openReader(page: Page, path: string): Promise<void> {
  await goto(page, path);
}

// openScannedURL —— a recruiter's phone opening what it read off a printed QR: the whole URL, host
// included, exactly as scanned (a QR that names the wrong host has to fail here, not be rebased).
export async function openScannedURL(page: Page, url: string): Promise<void> {
  await page.goto(url);
}

// openGate —— a code-less visitor lands on the gate (optionally carrying ?q=… / ?code=… in `path`).
// openHome —— the owner's public home page at `/`, as a visitor lands on it.
export async function openHome(page: Page): Promise<void> {
  await goto(page, '/');
}

export async function openGate(page: Page, path = '/gate'): Promise<void> {
  await goto(page, path);
}

// openCue —— the owner opens /cue, the full-screen phone view of the live cue feed. Its entry point
// IS its link (a page added to the home screen / opened by URL; no in-product click path to it), so
// this navigates straight there through the confined goto, like openReader.
export async function openCue(page: Page): Promise<void> {
  await goto(page, '/cue');
}
