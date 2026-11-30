// writings-editor-form.spec.ts -- the new-essay dialog and the editor's link tool (R44, F5 and F1).
//
//   F5  a new essay shows the title, short name and one-line summary, then the body. Cover, tags and
//       "listed under" wait behind one disclosure, "cover and listing"; the body needs no opening.
//   F1  the editor's link tool is a labelled address field, not window.prompt: a bad address is said
//       under the field, a good one makes the link, Esc cancels, and the dialog stays open.

import { test, expect } from '@/fixtures/test';
import type { Locator, Page } from '@playwright/test';

import { gotoAdminSection } from '@/fixtures/navigate';
import { claimFreshOwner } from '@/fixtures/seed';

const OWNER = {
  email: 'writing-form@example.com', password: 'correct-horse-battery-staple',
  handle: 'writingform', fullName: 'Writing Form Owner',
};

test.use({ ownerCredentials: { email: OWNER.email, password: OWNER.password } });
test.describe('writings: the new-essay dialog and the editor link tool', () => {
  test.beforeAll(async ({ playwright }) => { await claimFreshOwner(playwright, OWNER); });

  test('the new-essay dialog has the body on its first screen; cover and listing open on request', async ({ adminPage }) => {
    const modal = await openNewEssay(adminPage);
    await expect(modal.getByTestId('writing-field-body')).toBeVisible();
    await expect(modal.getByTestId('writing-field-cover-headline')).toBeHidden();
    await expect(modal.getByTestId('writing-field-tags')).toBeHidden();
    await expect(modal.getByTestId('writing-field-parent')).toBeHidden();
    await expect(modal.getByTestId('writing-field-publish').locator('..')).toHaveText('put on your page');
    await modal.getByTestId('writing-field-more').click();
    await expect(modal.getByTestId('writing-field-cover-headline')).toBeVisible();
    await expect(modal.getByTestId('writing-field-tags')).toBeVisible();
    await expect(modal.getByTestId('writing-field-parent')).toBeVisible();
  });

  test('the link tool: a bad address says why, a good one makes the link, Esc cancels', async ({ adminPage }) => {
    let nativePrompts = 0;
    adminPage.on('dialog', (d) => { nativePrompts += 1; void d.dismiss(); });
    await openNewEssay(adminPage);
    await adminPage.getByTestId('writing-field-body').click();
    await adminPage.keyboard.type('Read the docs');
    await selectLine(adminPage);
    await adminPage.getByTestId('bubble-link').click();
    const input = adminPage.getByTestId('bubble-link-input');
    await expect(adminPage.getByLabel('Link address')).toBeVisible();
    await input.fill('not a link');
    await input.press('Enter');
    await expect(input).toHaveAttribute('aria-invalid', 'true');
    await expect(input).toHaveAccessibleDescription(/https:\/\/, http:\/\/ or mailto:/);
    await input.fill('https://example.com/docs');
    await input.press('Enter');
    await expect(adminPage.getByTestId('bubble-link-panel')).toBeHidden();
    await expect(adminPage.locator('.writing-editor-surface a[href="https://example.com/docs"]')).toHaveText('Read the docs');
    await selectLine(adminPage);
    await adminPage.getByTestId('bubble-link').click();
    await adminPage.getByTestId('bubble-link-input').press('Escape');
    await expect(adminPage.getByTestId('bubble-link-panel')).toBeHidden();
    await expect(adminPage.getByTestId('writing-create-modal')).toBeVisible();
    expect(nativePrompts, 'no window.prompt').toBe(0);
  });

  // R45 E1/E2: the toolbar was drawn at the selection's viewport y plus the scroll, so it sat far
  // below the selection and the dialog's scroller clipped the link panel and its error line.
  for (const vp of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    test(`the toolbar sits at the selection and the bad-address panel stays in view (${vp.width}px)`, async ({ adminPage }) => {
      const modal = await openNewEssay(adminPage);
      // Resized after the dialog is open: at phone width the section nav is a drawer.
      await adminPage.setViewportSize(vp);
      await adminPage.getByTestId('writing-field-body').click();
      await adminPage.keyboard.type('Read the docs');
      await expect(adminPage.getByTestId('writing-field-body')).toContainText('Read the docs');
      await selectLine(adminPage);
      const sel = await selectionRect(adminPage);
      const bar = await boxOf(adminPage.getByTestId('bubble-toolbar'));
      expect(gap(bar, sel), 'toolbar within 60px of the selection').toBeLessThanOrEqual(60);
      await adminPage.getByTestId('bubble-link').click();
      const input = adminPage.getByTestId('bubble-link-input');
      await expect(input).toHaveAttribute('autocapitalize', 'none');
      await expect(input).toHaveAttribute('spellcheck', 'false');
      await input.fill('nope');
      await input.press('Enter');
      const reason = adminPage.getByTestId('bubble-link-panel').getByText(/Start the address with/);
      await expect(reason).toBeVisible();
      const scroller = await boxOf(modal.locator('.overflow-y-auto').first());
      for (const part of [input, reason]) {
        const b = await boxOf(part);
        expect(b.y, 'top inside the scroller').toBeGreaterThanOrEqual(scroller.y);
        expect(b.y + b.height, 'bottom inside the scroller').toBeLessThanOrEqual(scroller.y + scroller.height);
      }
    });
  }
});

// Select back to the line start. Re-pressed until the toolbar shows: a Shift+Home sent while the
// page is still settling (a resize, a cold dialog) can land before the editor takes it.
async function selectLine(page: Page): Promise<void> {
  await expect(async () => {
    await page.keyboard.press('Shift+Home');
    await expect(page.getByTestId('bubble-toolbar')).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 10_000 });
}

interface Box { x: number; y: number; width: number; height: number }

async function boxOf(l: Locator): Promise<Box> {
  const b = await l.boundingBox();
  if (!b) throw new Error('no box');
  return b;
}

async function selectionRect(page: Page): Promise<Box> {
  return page.evaluate(() => {
    const r = window.getSelection()!.getRangeAt(0).getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  });
}

// The vertical distance between two boxes (0 when they overlap).
function gap(a: Box, b: Box): number {
  return Math.max(0, a.y - (b.y + b.height), b.y - (a.y + a.height));
}

async function openNewEssay(page: Page) {
  await gotoAdminSection(page, 'writings');
  await page.waitForURL('**/admin/writings');
  await page.getByRole('button', { name: /new essay/i }).click();
  const modal = page.getByTestId('writing-create-modal');
  await expect(modal).toBeVisible();
  return modal;
}
