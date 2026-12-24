// admin-writing-rules.spec.ts — the owner writes a rule in the panel, tries a text against it, and
// sees it refuse a save in the corpus editor.
//
// Design: docs/design/writing-guides-and-rules.md, phase 3 (tests 22–23).

import type { Page } from '@playwright/test';

import { test, expect } from '@/fixtures/test';

import { gotoAdminSection } from '@/fixtures/navigate';
import { claimFreshOwner } from '@/fixtures/seed';

const OWNER = {
  email: 'alice@example.com',
  password: 'correct-horse-battery-staple',
  handle: 'alice',
  fullName: 'Alice Anderson',
};
const RULE = 'no-summary-closers';
const PHRASE = 'in conclusion';
const MESSAGE = 'End on the last fact. Do not announce the ending.';
const REFUSED_TITLE = 'Refused By A Rule';

test.use({ ownerCredentials: { email: OWNER.email, password: OWNER.password } });

async function addForbidRule(page: Page): Promise<void> {
  await gotoAdminSection(page, 'rules');
  await page.getByTestId('writing-rules-new').click();
  await page.getByTestId('writing-rules-field-id').fill(RULE);
  await page.getByTestId('writing-rules-field-kind').selectOption('forbid');
  await page.getByTestId('writing-rules-field-level').selectOption('hard');
  await page.getByTestId('writing-rules-field-message').fill(MESSAGE);
  await page.getByTestId('writing-rules-surface-wiki').check();
  await page.getByTestId('writing-rules-field-phrases').fill(PHRASE);
  await page.getByTestId('writing-rules-save').click();
  await expect(page.getByTestId(`writing-rules-row-${RULE}`)).toBeVisible();
}

async function tryText(page: Page, body: string): Promise<void> {
  await page.getByTestId('writing-rules-try-surface').selectOption('wiki');
  await page.getByTestId('writing-rules-try-title').fill('A Trial Text');
  await page.getByTestId('writing-rules-try-body').fill(body);
  await page.getByTestId('writing-rules-try-run').click();
}

test.describe('writing rules in admin', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async ({ playwright }) => {
    await claimFreshOwner(playwright, OWNER);
  });

  test('the owner adds a hard rule; it is listed with its strength', async ({ adminPage: page }) => {
    await addForbidRule(page);
    const row = page.getByTestId(`writing-rules-row-${RULE}`);
    await expect(page.getByTestId(`writing-rules-strength-${RULE}`)).toHaveAttribute('data-level', 'hard');
    await expect(row).toContainText(MESSAGE);
    await expect(row).toContainText('wiki');
    await expect(page.getByTestId(`writing-rules-refused-${RULE}`)).toContainText('0');
  });

  test('"try a text" shows the finding for a text with the phrase, and none for a clean one', async ({ adminPage: page }) => {
    await gotoAdminSection(page, 'rules');
    await tryText(page, `The gate reads each write.\n\nIn conclusion, it works.`);
    const result = page.getByTestId('writing-rules-try-result');
    await expect(result).toContainText(RULE);
    await expect(result).toContainText(MESSAGE);
    await expect(result).toContainText(/in conclusion/i);

    await tryText(page, 'The gate reads each write.');
    await expect(result).toHaveText('No finding.');
  });

  test('a refused save says why next to the editor; the rule counts it', async ({ adminPage: page }) => {
    await gotoAdminSection(page, 'wiki');
    await page.getByTestId('wiki-new-btn').click();
    await page.getByTestId('wiki-create-title').fill(REFUSED_TITLE);
    await page.getByTestId('wiki-create-body').fill('The gate reads each write.\n\nIn conclusion, it works.');
    await page.getByTestId('wiki-create-submit').click();

    const refusal = page.getByTestId('wiki-create-rule-refusal');
    await expect(refusal).toContainText(RULE);
    await expect(refusal).toContainText(MESSAGE);

    await gotoAdminSection(page, 'wiki');
    await expect(page.locator('[data-testid^="wiki-row-"]', { hasText: REFUSED_TITLE })).toHaveCount(0);

    await gotoAdminSection(page, 'rules');
    await expect(page.getByTestId(`writing-rules-refused-${RULE}`)).toContainText('1');
  });
});
