// microsite-preview-before-publish.spec.ts — the owner can SEE the page before it
// goes live, right where they write it.
//
// Why this file exists: the authoring panel used to write blind — a bare textarea and
// one "build + publish" button that shipped straight to /p/<slug>. The owner's words,
// touring the live instance: "at least give me a simple editor — writing here, I can't
// see the effect at all." The panel now AUTO-COMPILES as the owner types (no manual
// "build preview" button — owner: "他应该自己 compile，时刻都是最新的") and renders the build
// inline; a separate Publish → live promotes it.
//
// The criterion is the split itself: **the auto-built page renders inline but the visitor
// URL is still dark**; only Publish lights it up. A test that just checked "the preview
// shows the content" would pass even if staging had quietly gone live — which is the exact
// mistake this feature removes.

import { test, expect } from '@/fixtures/test';
import type { Page } from '@playwright/test';

import { claim } from '@/fixtures/admin';
import { resetInstance, findSetupToken } from '@/fixtures/instance';
import { openReader } from '@/fixtures/navigate';

const OWNER = {
  email: 'previewfirst@example.com',
  password: 'correct-horse-battery-staple',
  handle: 'previewfirst',
  fullName: 'Preview First Owner',
};

const SLUG = 'press-kit';
const MARKER = 'STAGED_BEFORE_LIVE_MARKER';
const APP = `export default function App() {\n  return <main><h1>${MARKER}</h1></main>;\n}`;

test.use({ ownerCredentials: { email: OWNER.email, password: OWNER.password } });

test.describe('microsites · preview before publish', () => {
  test.beforeAll(async ({ playwright }) => {
    resetInstance();
    const request = await playwright.request.newContext();
    await claim(request, findSetupToken(), {
      email: OWNER.email, password: OWNER.password,
      handle: OWNER.handle, fullName: OWNER.fullName,
    });
    await request.dispose();
  });

  // Publish must state what it can't do yet — never disabled: pressing it without a slug flags
  // the slug field and says why, which is not the same as a dead button (F-N-1's shape).
  test('the editor is fillable and Publish gates on the slug', async ({ adminPage: page }) => {
    await openReader(page, '/admin/edit/new');

    await expect(page.getByTestId('microsite-source')).toBeVisible();
    const slug = page.getByTestId('microsite-slug');
    await expect(page.getByTestId('microsite-publish')).toBeEnabled();
    await page.getByTestId('microsite-publish').click();
    await expect(slug, 'an empty press flags the slug field').toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByTestId('microsite-need-slug')).toBeVisible();

    await slug.fill('anything');
    await expect(slug, 'typing a slug clears the flag').not.toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByTestId('microsite-need-slug')).toHaveCount(0);

    // The editor is a real, fillable field (CodeMirror's contenteditable surface).
    await fillSource(page, APP);
    await expect(page.getByTestId('microsite-source').locator('.cm-content')).toContainText(MARKER);
  });

  // The whole point: staged renders inline, and the visitor URL is STILL dark until publish.
  test('build preview renders inline but does not go live; publish does', async ({ adminPage: page }) => {
    // Two real sandbox builds may queue behind this one (one-at-a-time builder), so the
    // budget is for queueing, not for a build that never comes ([[red-in-the-wrong-place]]).
    test.setTimeout(300_000);
    await buildPreview(page, SLUG, APP);

    // 1. It renders inline — the staging iframe shows the page's heading.
    await expect(
      page.frameLocator('[data-testid="microsite-staging-frame"]').getByRole('heading', { name: MARKER }),
      'the staged build renders in the panel',
    ).toBeVisible({ timeout: 30_000 });

    // 2. **But it is not live** — the visitor URL is still dark. This is the criterion
    //    that fails if "build preview" ever quietly promoted.
    const beforePublish = await page.request.get(`/api/v1/microsites/${SLUG}`);
    expect(beforePublish.status(), 'a staged-only page must not serve to visitors')
      .toBeGreaterThanOrEqual(400);

    // 3. Publish promotes the build already staged (no rebuild) → the visitor URL lights up.
    await page.getByTestId('microsite-publish').click();
    await expect.poll(async () => {
      const after = await page.request.get(`/api/v1/microsites/${SLUG}`);
      return after.status();
    }, { message: 'after publish the visitor URL serves', timeout: 60_000 }).toBe(200);

    // And the live page really carries the content (panel "success" is not the criterion).
    await openReader(page, `/p/${SLUG}`);
    await expect(page.getByRole('heading', { name: MARKER })).toBeVisible({ timeout: 20_000 });
  });

  // Owner, 2026-11-30: a page with the chat agent stayed blank in the preview. The preview frame is
  // sandboxed without allow-same-origin, so reading localStorage throws; the agent read its stored
  // session unguarded at mount and took the whole page down. The page above has no agent, so it
  // never touched storage.
  test('a page with the chat agent renders in the preview too', async ({ adminPage: page }) => {
    test.setTimeout(300_000);
    await buildPreview(page, 'with-agent', AGENT_APP);
    await expect(
      page.frameLocator('[data-testid="microsite-staging-frame"]').getByRole('heading', { name: AGENT_MARKER }),
      'the page renders around its agent',
    ).toBeVisible({ timeout: 30_000 });
  });
});

const AGENT_MARKER = 'PAGE_WITH_AGENT_MARKER';
const AGENT_APP = `import { AgentWidget } from '@standmeet/sdk';
export default function App() {
  return <main><h1>${AGENT_MARKER}</h1><AgentWidget /></main>;
}`;

// buildPreview — fill the panel; typing AUTO-COMPILES (no button), so just wait for the build
// to reach a terminal state. Only waits for terminal: asserting "still building" holds for any
// implementation.
async function buildPreview(page: Page, slug: string, source: string): Promise<void> {
  await openReader(page, '/admin/edit/new');
  await page.waitForURL('**/admin/edit/new', { timeout: 10_000 });
  await page.getByTestId('microsite-slug').fill(slug);
  await fillSource(page, source); // editing schedules the build automatically — no "build preview" click
  await expect(page.getByTestId('microsite-build-status'))
    .toHaveText(/built/i, { timeout: 180_000 });
}

// fillSource — set the active file's source in the CodeMirror editor via its contenteditable
// surface; fill() pastes in one shot so bracket-closing doesn't corrupt the JSX.
async function fillSource(page: Page, source: string): Promise<void> {
  const body = page.getByTestId('microsite-source').locator('.cm-content');
  await body.click();
  await body.fill(source);
}
