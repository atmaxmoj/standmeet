// use-microsites —— state for /admin/microsites.

'use client';

import { useEffect, useRef, useState } from 'react';

import { z } from 'zod';
import { create } from 'zustand';

import { adminAPI } from '@/lib/api/admin';
import { fetchHomepageSEO } from '@/lib/api/microsites';
import { APIError } from '@/lib/api/api-error';
import { createPagedStore, usePaged, type PagedState } from '@/lib/state/create-paged-store';
import type { ResourceStatus } from '@/lib/state/status';
import { useLongPoll } from '@/lib/long-poll/use-long-poll';

const MicrositeSummarySchema = z.object({
  id: z.string(), slug: z.string(), title: z.string(), status: z.string(),
  has_live: z.boolean(), has_staging: z.boolean(), live_build_id: z.string().optional(),
  // bound_codes —— which codes open this page (the other end of the
  // binding). nullish so an old backend doesn't crash the whole list
  // ([[zod-unknown-is-not-optional]]: a missing field from the server silently fails the whole schema).
  bound_codes: z.array(z.string()).nullish(),
  allow_byoai: z.boolean().nullish(),
  // open_without_code —— may a visitor with no code open the page.
  open_without_code: z.boolean().nullish(),
  // latest_build_id —— the panel uses this to decide "the preview should
  // refresh now": the agent produces a new id on every build, the only value
  // that changes along with what the owner directs. optional: the backend
  // has omitempty, and a missing field shouldn't crash the whole list ([[zod-unknown-is-not-optional]]).
  latest_build_id: z.string().optional(),
  latest_build_status: z.string().optional(),
  // preview_url —— the src for the panel's iframe, with the token already
  // signed into it. **Never assembled on the frontend**: the token needs the
  // server's key, and an address the frontend assembles on its own is bound
  // to drift from the server's format eventually — after which the preview goes blank with nothing erroring.
  preview_url: z.string().optional(),
  // seo_title / seo_description —— per-page SEO the editor shows + edits. optional so an old
  // backend (no columns) doesn't fail the whole list ([[zod-unknown-is-not-optional]]).
  seo_title: z.string().optional(),
  seo_description: z.string().optional(),
  seo_image: z.string().optional(),
  created_at: z.string(), updated_at: z.string(),
});
export type MicrositeSummary = z.infer<typeof MicrositeSummarySchema>;

// PreviewView —— the three values the preview block needs.
export interface PreviewView {
  src: string;
  buildID: string;
  status: string;
}

// previewView —— where each of the three optional fields resolves to. Lives
// in lib, not the component: the presentation layer's branching cap is 3, and three `??` already fill it — judgment lives here, the component only lays it out.
export function previewView(page: MicrositeSummary): PreviewView {
  return {
    src: page.preview_url ?? '',
    buildID: page.latest_build_id ?? '',
    status: page.latest_build_status ?? '',
  };
}

// previewIsLive —— the preview pane always shows the LATEST build; that build IS the live one only
// when its id equals the live build id. Otherwise the preview is a staging build not yet promoted
// (or the page was never made live). This drives the pane's live/staging caption — the caption used
// to be a hardcoded "not yet live", which lied whenever the previewed build was already the live one.
export function previewIsLive(page: MicrositeSummary): boolean {
  const latest = page.latest_build_id ?? '';
  return latest !== '' && latest === page.live_build_id;
}

// usePinnedPreviewSrc —— the preview iframe's src, pinned to buildID.
//
// The token in preview_url is signed fresh by the backend on every request
// (time.Now()), and the list is refetched on every long-poll return — so the
// same build's src gets a new token each time. The iframe's key stays stable,
// but the moment src changes, React updates the src attribute → the whole
// iframe reloads, and the owner watches the preview flicker on every refetch.
// This only swaps src when buildID actually changes (a new build has
// landed); token churn leaves it alone. The logic lives in lib, not the
// component, because the presentation layer bans if (complexity capped at 3).
export function usePinnedPreviewSrc(buildID: string, src: string): string {
  const pinned = useRef({ buildID: '', src: '' });
  if (buildID !== '' && buildID !== pinned.current.buildID) {
    pinned.current = { buildID, src };
  }
  return pinned.current.src;
}

const BuildSchema = z.object({
  build_id: z.string(), status: z.string(), error_message: z.string().nullish(),
});
export type BuildView = z.infer<typeof BuildSchema>;

export type MicrositesBodyState = 'loading' | 'error' | 'empty' | 'list';

export interface MicrositesHook {
  status: ResourceStatus;
  rows: readonly MicrositeSummary[];
  error: string | null;
  page: PagedState<MicrositeSummary>;
  refresh: () => Promise<void>;
  createPage: (slug: string, title: string) => Promise<void>;
  writeFile: (slug: string, path: string, content: string) => Promise<void>;
  build: (slug: string) => Promise<BuildView>;
  getBuild: (buildID: string) => Promise<BuildView>;
  promote: (slug: string, buildID: string) => Promise<void>;
  setByoai: (slug: string, allow: boolean) => Promise<void>;
  setOpenWithoutCode: (slug: string, open: boolean) => Promise<void>;
  rollback: (slug: string) => Promise<void>;
  removePage: (slug: string) => Promise<void>;
  unpublish: (slug: string) => Promise<void>;
  renamePage: (slug: string, newSlug: string) => Promise<void>;
  setSEO: (slug: string, title: string, description: string, image: string) => Promise<void>;
}

// micrositesPage —— the pages table: every page but the homepage (which has its own card), newest
// first, one page at a time (docs/design/paging.md).
export const micrositesPage = createPagedStore({
  name: 'microsites', path: '/microsites', item: MicrositeSummarySchema, params: { scope: 'pages' },
});

// micrositeOptionsPage —— the page options in a code card's "opens" select. One shared store for
// every card (a store per card would be one request per card). ponytail: the newest 200 pages
// only; a card keeps its current page as an option even when it is older. Add a search box to
// the select if an owner ever passes 200 pages.
const micrositeOptionsPage = createPagedStore({
  name: 'microsite-options', path: '/microsites', item: MicrositeSummarySchema,
  params: { limit: '200' },
});

// micrositesVersion —— bumped whenever a page changes (a mutation here, or a build settling
// elsewhere): every single-page read (useMicrosite) re-reads on it.
const micrositesVersion = create<{ v: number; bump: () => void }>((set) => ({
  v: 0, bump: () => set((s) => ({ v: s.v + 1 })),
}));

// refreshMicrosites —— re-read everything that shows a page: the table, the options, one-page reads.
async function refreshMicrosites(): Promise<void> {
  micrositesVersion.getState().bump();
  await Promise.all([micrositesPage, micrositeOptionsPage, allMicrositesPage]
    .filter((s) => s.getState().status !== 'idle')
    .map((s) => s.getState().reload()));
}

export function useMicrosites(): MicrositesHook {
  const page = usePaged(micrositesPage);
  // The owner is often directing an agent to change this page in another window. A held long-poll
  // (GET /microsites/wait answers the instant a build settles, cursor = version) makes the panel
  // follow those builds live without a manual refresh. It runs in a WORKER so the held socket never
  // sits on the main thread's connections and blocks navigation — terminating the worker on unmount
  // (inside useLongPoll) kills the held request instantly ([[long-poll-worker-infra]]).
  useLongPoll({ url: '/api/admin/microsites/wait' }, () => { void refreshMicrosites(); });
  return {
    status: page.status, rows: page.items, error: page.error, page,
    refresh: refreshMicrosites,
    createPage, writeFile, build, getBuild, promote, setByoai, rollback, removePage, unpublish, renamePage,
    setSEO, setOpenWithoutCode,
  };
}

// useMicrosite —— one page by slug ('' = none), read on its own: the editor, the SEO panel and the
// homepage card need their page whether or not it is on the table's loaded page. Re-reads when
// anything changes a page (micrositesVersion) and follows builds via the same long-poll.
export function useMicrosite(slug: string): { row: MicrositeSummary | undefined; loaded: boolean } {
  const [state, setState] = useState<{ slug: string; row: MicrositeSummary | undefined }>(
    { slug: '', row: undefined },
  );
  const version = micrositesVersion((s) => s.v);
  useLongPoll({ url: '/api/admin/microsites/wait' }, () => { micrositesVersion.getState().bump(); });
  useEffect(() => {
    let alive = true;
    if (slug === '') return undefined;
    void adminAPI.get(`/microsites?slug=${encodeURIComponent(slug)}`, OnePageSchema)
      .then((r) => { if (alive) setState({ slug, row: r.items[0] }); })
      .catch(() => { if (alive) setState({ slug, row: undefined }); });
    return () => { alive = false; };
  }, [slug, version]);
  return { row: state.slug === slug ? state.row : undefined, loaded: state.slug === slug };
}

const OnePageSchema = z.object({ items: z.array(MicrositeSummarySchema) });

// allMicrositesPage —— every page, homepage included (the data section lists each page's store).
const allMicrositesPage = createPagedStore({
  name: 'microsites-all', path: '/microsites', item: MicrositeSummarySchema,
});

export function useAllMicrosites(): PagedState<MicrositeSummary> {
  return usePaged(allMicrositesPage);
}

// useMicrositeOptions —— the pages a code can open (shared by every code card).
export function useMicrositeOptions(): readonly MicrositeSummary[] {
  return usePaged(micrositeOptionsPage).items;
}

// A mutation always throws, finished up by the caller with useAction
// (success toast / failure report) — if it were swallowed into false, "the
// build never ran" and "the build ran but failed" would be indistinguishable on screen.
async function createPage(slug: string, title: string): Promise<void> {
  await adminAPI.post('/microsites/', { slug, title }, z.object({ slug: z.string() }));
  await refreshMicrosites();
}

// renamePage — change the page's slug (its /p/<slug> address). Bound codes follow by id; the
// caller navigates to the new editor route on success.
async function renamePage(slug: string, newSlug: string): Promise<void> {
  await adminAPI.put(`/microsites/${slug}/slug`, { new_slug: newSlug }, z.object({}).passthrough());
  await refreshMicrosites();
}

// seoInit — a page's current SEO values as plain strings (the editor's initial field state). In
// lib so the SeoPanel component stays under the presentation-layer branching cap (three `??`).
export function seoInit(row: MicrositeSummary): SeoInit {
  return {
    title: row.seo_title ?? '',
    desc: row.seo_description ?? '',
    image: row.seo_image ?? '',
  };
}

// SeoInit — the editor's initial SEO field values (plain strings).
export interface SeoInit { title: string; desc: string; image: string }

const EMPTY_SEO_INIT: SeoInit = { title: '', desc: '', image: '' };

// useHomepageSeoInit — the HOMEPAGE editor loads its current SEO from the owner store (the site
// root's SEO is owner-level, decoupled from the `home` microsite — there may be no `home` row to
// read). Returns { loaded, init }; when disabled (a /p page, which reads its own row) it resolves
// immediately to empty and is ignored by the caller. `loaded` gates the panel so it renders with
// the real values, not a flash of empty.
export function useHomepageSeoInit(enabled: boolean): { loaded: boolean; init: SeoInit } {
  const [state, setState] = useState<{ loaded: boolean; init: SeoInit }>({
    loaded: false, init: EMPTY_SEO_INIT,
  });
  useEffect(() => {
    if (!enabled) {
      setState({ loaded: true, init: EMPTY_SEO_INIT });
      return undefined;
    }
    let alive = true;
    void fetchHomepageSEO().then((s) => {
      if (alive) {
        setState({ loaded: true, init: { title: s.title, desc: s.description, image: s.image } });
      }
    });
    return () => { alive = false; };
  }, [enabled]);
  return state;
}

// seoPanelInit —— the SEO panel's initial values + whether they're ready to show. The homepage reads
// the owner store (async → wait for `loaded`); a /p page reads its own already-loaded row. Derived
// here so the SeoPanel component stays under the presentation branching cap.
export function seoPanelInit(
  isHome: boolean,
  home: { loaded: boolean; init: SeoInit },
  row: MicrositeSummary | undefined,
): { init: SeoInit; ready: boolean } {
  const init = isHome ? home.init : (row === undefined ? EMPTY_SEO_INIT : seoInit(row));
  const ready = isHome ? home.loaded : true;
  return { init, ready };
}

// setSEO — set this page's per-page SEO (title + description + OG/share-card image), injected into
// the served <head>.
async function setSEO(slug: string, title: string, description: string, image: string): Promise<void> {
  await adminAPI.put(`/microsites/${slug}/seo`,
    { seo_title: title, seo_description: description, seo_image: image },
    z.object({}).passthrough());
  await refreshMicrosites();
}

async function writeFile(slug: string, path: string, content: string): Promise<void> {
  await adminAPI.put(`/microsites/${slug}/files`, { path, content }, z.object({}).passthrough());
}

async function build(slug: string): Promise<BuildView> {
  return adminAPI.post(`/microsites/${slug}/build`, {}, BuildSchema);
}

async function getBuild(buildID: string): Promise<BuildView> {
  return adminAPI.get(`/microsites/builds/${buildID}`, BuildSchema);
}

async function promote(slug: string, buildID: string): Promise<void> {
  await adminAPI.post(`/microsites/${slug}/live`, { build_id: buildID },
    z.object({}).passthrough());
  await refreshMicrosites();
}

// DraftFiles — the editor's file bundle: path → source. The mini-IDE loads it (loadDraft), edits
// several files, and stages/ships the whole bundle at once (stageFiles / shipFilesLive).
const DraftFilesSchema = z.object({ files: z.record(z.string(), z.string()) });
export type DraftFiles = Record<string, string>;

// loadDraft — the page's current draft files, for the editor to open an existing page.
export async function loadDraft(slug: string): Promise<DraftFiles> {
  const { files } = await adminAPI.get(`/microsites/${slug}/files`, DraftFilesSchema);
  return files;
}

// FreshSlugs —— the editor at /admin/edit/new passes the slugs it has created so far. A slug not in
// the set is a page being created NOW: its slug must be new, so a 409 is a refusal ("already
// used"), not "it already exists", and `home` is refused before any request. Without this, a new
// page typed with an existing slug wrote its files into that page's draft (or the homepage's).
export type FreshSlugs = Set<string>;

// stageFiles — create-if-needed → write EACH file → build → poll. The multi-file generalisation of
// stagePage (which is now just the one-file case).
export async function stageFiles(
  slug: string, files: DraftFiles, onTick: (b: BuildView) => void, fresh?: FreshSlugs,
): Promise<BuildView> {
  await ensurePage(slug, fresh);
  for (const [path, content] of Object.entries(files)) {
    await writeFile(slug, path, content);
  }
  const started = await build(slug);
  onTick(started);
  const settled = await pollBuild(started.build_id, onTick);
  await refreshMicrosites();
  return settled;
}

// shipFilesLive — publish the whole bundle. Reuses an already-built staging build when present.
export async function shipFilesLive(
  slug: string, files: DraftFiles, staged: BuildView | null, onTick: (b: BuildView) => void,
  fresh?: FreshSlugs,
): Promise<void> {
  if (staged?.status === 'built') {
    await promote(slug, staged.build_id);
    return;
  }
  const settled = await stageFiles(slug, files, onTick, fresh);
  await promoteIfBuilt(slug, settled);
}

// ensurePage —— the first step of the publish sequence is "**does this page
// exist**", not "create a new page".
//
// The most common thing on this screen is revising and republishing. The
// previous version hardcoded createPage as step one, so publishing the same
// slug a second time hit a 409 and the whole sequence stopped right there:
// the source never got written, the build never ran, production stayed old
// — the panel's one and only button **never worked** on an already-existing page (F-P-2).
//
// Only a 409 is swallowed. Every other failure is still rethrown: treating a
// 500 as "it already exists" would send the subsequent write and build
// against a page that doesn't exist, and the owner would just see an unexplainable build failure.
//
// A fresh slug (see FreshSlugs) is the exception: it is created, never adopted.
async function ensurePage(slug: string, fresh?: FreshSlugs): Promise<void> {
  if (fresh !== undefined && !fresh.has(slug)) {
    await createFresh(slug, fresh);
    return;
  }
  try {
    await createPage(slug, slug);
  } catch (e) {
    if (!(e instanceof APIError) || e.status !== 409) throw e;
  }
}

// createFresh —— a new page's create, with nothing swallowed. `home` is refused here: the backend
// answers its create with 200 (it ensures the homepage), so only the client can tell "new" from
// "the homepage". The 409 of a taken slug propagates (slug_taken → under the slug field).
async function createFresh(slug: string, fresh: FreshSlugs): Promise<void> {
  if (slug === HOME_SLUG) throw new APIError(409, 'home_reserved', 'home is the reserved homepage');
  await createPage(slug, slug);
  fresh.add(slug);
}

const HOME_SLUG = 'home';

async function pollBuild(id: string, onTick: (b: BuildView) => void): Promise<BuildView> {
  for (;;) {
    await new Promise((r) => { setTimeout(r, POLL_MS); });
    const row = await getBuild(id);
    onTick(row);
    if (row.status === 'built' || row.status === 'failed') return row;
  }
}

// promoteIfBuilt —— goes live only on a successful build. **A failure must
// never touch production**: a failed build replacing a page already in service would be the worst kind of "success".
async function promoteIfBuilt(slug: string, settled: BuildView): Promise<void> {
  if (settled.status !== 'built') return;
  await promote(slug, settled.build_id);
}

const POLL_MS = 1500;

// rollback / removePage —— **taking something down**. If the owner can
// publish from the panel, they must be able to unpublish from the panel too:
// without these two, the rule "admin takes it down, visitors lose access" is
// simply unenforceable from the panel — the owner would have to open a
// Claude session and call MCP just to take down something they just published (F-P-4).
//
// rollback only unpublishes (the build still exists, can go live again);
// delete removes the whole page. The two actions are kept separate because
// their consequences are different.
async function rollback(slug: string): Promise<void> {
  await adminAPI.post(`/microsites/${slug}/rollback`, {}, z.object({}).passthrough());
  await refreshMicrosites();
}

async function removePage(slug: string): Promise<void> {
  await adminAPI.deleteVoid(`/microsites/${slug}`);
  await refreshMicrosites();
}

// unpublish —— clear the live build entirely so the page serves nothing. This is how the reserved
// homepage is "deleted": it can't be hard-removed (singleton pinned to `/`), so clearing live
// reverts `/` to the built-in DefaultHome; the draft is kept for re-publishing.
async function unpublish(slug: string): Promise<void> {
  await adminAPI.post(`/microsites/${slug}/unpublish`, {}, z.object({}).passthrough());
  await refreshMicrosites();
}

async function setByoai(slug: string, allow: boolean): Promise<void> {
  await adminAPI.put(`/microsites/${slug}/byoai`, { allow_byoai: allow },
    z.object({}).passthrough());
  await refreshMicrosites();
}

async function setOpenWithoutCode(slug: string, open: boolean): Promise<void> {
  await adminAPI.put(`/microsites/${slug}/open-without-code`, { open_without_code: open },
    z.object({}).passthrough());
  await refreshMicrosites();
}

// rows defaults to hook.rows, but the section passes the homepage-filtered rows: the homepage is
// pulled out into its own card, so an instance with only a `home` page has an empty *table* and
// must show the empty state, not a list with the home row stripped out to nothing.
export function pickMicrositesBodyState(
  hook: Pick<MicrositesHook, 'status' | 'error' | 'rows'>,
  rows: readonly MicrositeSummary[] = hook.rows,
): MicrositesBodyState {
  // Once there's data, the list keeps showing — a background refresh flips
  // status to 'loading', and if the list were swapped for a skeleton then, the
  // whole row (preview iframe included) would unmount and remount → the preview
  // flickering and reloading on every refetch (pentest / owner feedback
  // 2026-09-01). The skeleton belongs only to the **first load** (before any
  // data exists); a background refresh shouldn't interrupt what's already being viewed.
  if (rows.length > 0) return 'list';
  if (hook.status === 'idle' || hook.status === 'loading') return 'loading';
  if (hook.status === 'error') return 'error';
  return 'empty';
}
