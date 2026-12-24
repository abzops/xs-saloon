import { expect, test, type Page } from '@playwright/test';
import { stub } from './api';

const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
});
const clean = async (page: Page) => {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(over, 'page scrolls sideways').toBeLessThanOrEqual(1);
  expect(errors).toEqual([]);
};

test('phone Back closes an open sheet and stays on the page', async ({ page }) => {
  await stub(page, 'owner');
  await page.goto('/s/glow/clients');
  await page.goto('/s/glow/team');
  const sheet = page.getByRole('dialog');
  await page.getByRole('button', { name: 'Add team member' }).click();
  await expect(sheet).toBeVisible();
  await page.goBack();
  await expect(sheet).toHaveCount(0);
  await expect(page).toHaveURL(/\/team$/);
  // closing with the X leaves nothing behind: one Back goes to the page before
  await page.getByRole('button', { name: 'Add team member' }).click();
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toHaveCount(0);
  await page.waitForTimeout(200);
  await page.goBack();
  await expect(page).toHaveURL(/\/clients$/);
  await clean(page);
});

test('Back closes a booking opened from its link', async ({ page }) => {
  await stub(page, 'owner');
  await page.goto('/s/glow/calendar');
  await page.locator('.appt').first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).toHaveURL(/\/calendar/);
  await clean(page);
});

test('typing in a sheet keeps the keyboard when the page behind refreshes', async ({ page }) => {
  await page.clock.install();
  await stub(page, 'owner');
  let empty = false; // the list behind the sheet changes while someone is typing
  await page.route('**/rest/v1/appointments*', (r) => (empty && r.request().method() === 'GET' ? r.fulfill({ json: [], headers: { 'access-control-allow-origin': '*' } }) : r.fallback()));
  await page.goto('/s/glow/calendar');
  await expect(page.locator('.appt')).toHaveCount(3);
  await page.getByRole('button', { name: 'Leave' }).click();
  await page.clock.runFor(1000);
  const reason = page.getByRole('dialog').getByLabel(/Reason|Note/).first();
  await reason.click();
  await page.keyboard.type('Fam');
  empty = true;
  await page.clock.runFor(65_000);
  await expect(page.locator('.appt')).toHaveCount(0);
  await expect(reason).toBeFocused();
  await page.keyboard.type('ily');
  await expect(reason).toHaveValue('Family');
});

test('a popup opened just as another one closes stays open', async ({ page }) => {
  await stub(page, 'owner');
  await page.goto('/s/glow/clients');
  await page.goto('/s/glow/team');
  const add = page.getByRole('button', { name: 'Add team member' });
  await add.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  // the worst moment: the app has asked the browser to go back, and the browser has not answered yet
  await page.evaluate(() => {
    const back = window.history.back.bind(window.history);
    window.history.back = () => { back(); window.history.back = back; document.querySelector<HTMLElement>('[aria-label="Add team member"]')!.click(); };
  });
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await page.waitForTimeout(1200);
  await expect(page.getByRole('dialog')).toHaveCount(1);
  // and Back still works for it, once
  await page.goBack();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).toHaveURL(/\/team$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/clients$/);
});
