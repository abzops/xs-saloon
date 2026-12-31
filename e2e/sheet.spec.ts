import { expect, test, type Page } from '@playwright/test';
import { id, stub } from './api';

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

// Every moment around the end of a popup, in thousandths of a second.
const MOMENTS = [0, 10, 40, 70, 78, 80, 81, 82, 83, 84, 85, 86, 87, 90, 100, 140];
/** Close the popup and, `ms` after it is gone, press something else. */
const closeThen = (page: Page, selector: string, ms: number) => page.evaluate(([selector, ms]) => new Promise<void>((done) => {
  const seen = new MutationObserver(() => {
    if (document.querySelector('[role="dialog"]')) return;
    seen.disconnect();
    const at = performance.now() + (ms as number);
    const press = () => { if (performance.now() < at) { setTimeout(press, 0); return; } document.querySelector<HTMLElement>(selector as string)!.click(); done(); };
    press();
  });
  seen.observe(document.body, { childList: true, subtree: true });
  document.querySelector<HTMLElement>('[role="dialog"] [data-close]')!.click();
}), [selector, ms] as const);

test('a popup opened just as another one closes stays open', async ({ page }) => {
  await stub(page, 'owner');
  await page.goto('/s/glow/clients');
  await page.goto('/s/glow/team');
  await page.getByRole('button', { name: 'Add team member' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  for (const ms of MOMENTS) {
    await closeThen(page, '[aria-label="Add team member"]', ms);
    await page.waitForTimeout(450);
    await expect(page.getByRole('dialog'), `opened ${ms} ms after`).toHaveCount(1);
  }
  // and Back still works for it, once
  await page.goBack();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).toHaveURL(/\/team$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/clients$/);
});

test('a page opened just as a popup closes is not undone', async ({ page }) => {
  await stub(page, 'owner');
  await page.goto('/s/glow/clients');
  await page.goto('/s/glow/team');
  for (const ms of MOMENTS) {
    await page.getByRole('button', { name: 'Add team member' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await closeThen(page, 'a[href$="/calendar"]', ms);
    await page.waitForTimeout(250);
    await expect(page, `pressed ${ms} ms after`).toHaveURL(/\/calendar$/);
    await expect(page.locator('.cal')).toBeVisible();
    // one Back goes to the page before
    await page.goBack();
    await expect(page).toHaveURL(/\/team$/);
  }
  await page.goBack();
  await expect(page).toHaveURL(/\/clients$/);
});

test('a full page load just after a popup closes is not cancelled, and Back passes over the popup', async ({ page }) => {
  await stub(page, 'owner');
  await page.goto('/s/glow/clients');
  await page.goto('/s/glow/team');
  for (const ms of [0, 60, 80, 84, 100]) {
    await page.getByRole('button', { name: 'Add team member' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.waitForTimeout(ms);
    await page.goto('/s/glow/services');
    await expect(page.getByRole('heading', { name: 'Services' })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/team$/);
    await expect(page.getByRole('button', { name: 'Add team member' })).toBeVisible();
  }
  await page.goBack();
  await expect(page).toHaveURL(/\/clients$/);
});

test('a page opened from a link inside a popup: one Back returns', async ({ page }) => {
  await stub(page, 'owner');
  await page.goto('/s/glow/calendar');
  await page.locator('.appt').first().click();
  await page.getByRole('dialog').locator('a[href*="/clients/"]').first().click();
  await expect(page).toHaveURL(/\/clients\//);
  await expect(page.locator('main').getByRole('heading', { name: 'Lakshmi Nair' })).toBeVisible(); // like a person: Back only once the page is there
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(/\/calendar/);
  // the popup was left behind: Back must not open it again (QA, 24 Dec)
  await page.waitForTimeout(400);
  await expect(page.locator('.appt').first()).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('a booking opened from Home: its popup opens once, and Back never opens it again', async ({ page }) => {
  await stub(page, 'owner');
  await page.goto('/s/glow');
  await page.locator('a[href*="/calendar?"][href*="a="]').first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page).toHaveURL(/\/calendar(\?d=[\d-]+)?$/);
  await page.getByRole('dialog').locator('a[href*="/clients/"]').first().click();
  await expect(page).toHaveURL(/\/clients\//);
  await expect(page.locator('main').getByRole('heading', { name: 'Lakshmi Nair' })).toBeVisible(); // like a person: Back only once the page is there
  await page.goBack();
  await expect(page).toHaveURL(/\/calendar/);
  await expect(page.locator('.appt').first()).toBeVisible();
  await page.waitForTimeout(400);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(/\/s\/glow$/);
});

test('Book on Home: the closed booking form never comes back after Back (QA, 25 Dec)', async ({ page }) => {
  await stub(page, 'owner');
  await page.goto('/s/glow');
  await page.locator('a[href$="/calendar?new=1"]').first().click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await expect(page).toHaveURL(/\/calendar$/);
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toHaveCount(0);
  await page.locator('a[href$="/clients"]:visible').first().click();
  await expect(page).toHaveURL(/\/clients$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/calendar$/);
  await page.waitForTimeout(500);
  await expect(sheet).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.appt').first()).toBeVisible();
  await expect(sheet).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(/\/s\/glow$/);
  await clean(page);
});

test('a link to one team member opens once (QA, 25 Dec)', async ({ page }) => {
  await stub(page, 'owner');
  await page.goto('/s/glow/clients');
  await page.goto('/s/glow/team');
  await page.goto(`/s/glow/team?full=1&p=${id(3)}`);
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await expect(page).toHaveURL(/\/team\?full=1$/);
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toHaveCount(0);
  await page.locator('a[href$="/clients"]:visible').first().click();
  await page.goBack();
  await expect(page).toHaveURL(/\/team\?full=1$/);
  await page.waitForTimeout(500);
  await expect(sheet).toHaveCount(0);
});

test('Easy view, Book on Home: Back never opens the closed booking steps again (QA, 25 Dec)', async ({ page }) => {
  await stub(page, 'owner', { easy: true });
  await page.goto('/s/glow');
  await page.locator('a[href$="/calendar?new=1"]').first().click();
  await expect(page).toHaveURL(/\/calendar$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/s\/glow$/);
  await expect(page.locator('a[href$="/calendar?new=1"]').first()).toBeVisible();
});
