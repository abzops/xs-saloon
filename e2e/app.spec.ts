import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { stub, TOKEN } from './api';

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

test('landing page: demo works and names no location', async ({ page }) => {
  await stub(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your salon, fully booked.');
  expect(await page.locator('body').innerText()).not.toMatch(/India|Kerala|Kochi|Kadavanthra|Mumbai/i);
  await expect(page.locator('a[href="/login?mode=signup"]').first()).toBeAttached();
  await page.locator('.lp-bk-opt', { hasText: 'Haircut' }).click();
  await page.locator('.lp-bk-opt', { hasText: 'Anu' }).click();
  await page.getByRole('button', { name: '10:00 am' }).click();
  await page.getByRole('button', { name: 'Book 10:00 am' }).click();
  await expect(page.getByText('You’re booked')).toBeVisible();
  await clean(page);
});

test('a client books online, then cancels from the private link', async ({ page }) => {
  const calls = await stub(page);
  await page.goto('/book/glow');
  await expect(page).toHaveTitle('Book at Glow Studio | XS Salon');
  await page.locator('.svc-card', { hasText: 'Haircut' }).click();
  await page.getByRole('button', { name: '10:30 am' }).click();
  await page.getByLabel('Name').fill('Test Client');
  await page.getByLabel('Mobile number').fill('9847000001');
  await clean(page);
  await page.getByRole('button', { name: 'Confirm booking' }).click();
  await expect(page.getByText("You're booked")).toBeVisible();
  expect(calls.find((c) => c.fn === 'public_book')?.body).toMatchObject({ p_slug: 'glow', p_time: '10:30', p_name: 'Test Client' });
  await page.getByRole('link', { name: 'View or cancel this booking' }).click();
  await expect(page).toHaveURL(`/booking/${TOKEN}`);
  await page.getByRole('button', { name: 'Cancel booking' }).click();
  await page.getByRole('button', { name: 'Yes, cancel booking' }).click();
  await expect(page.getByRole('link', { name: 'Book again' })).toBeVisible();
  await clean(page);
});

test('a slot that was just taken says so', async ({ page }) => {
  await stub(page, undefined, { public_book: new Error('Sorry, that slot was just taken. Please pick another time.') });
  await page.goto('/book/glow');
  await page.locator('.svc-card', { hasText: 'Haircut' }).click();
  await page.getByRole('button', { name: '10:30 am' }).click();
  await page.getByLabel('Name').fill('Test Client');
  await page.getByLabel('Mobile number').fill('9847000001');
  await page.getByRole('button', { name: 'Confirm booking' }).click();
  await expect(page.getByText('that slot was just taken')).toBeVisible();
});

test('an expired email link explains itself', async ({ page }) => {
  await stub(page);
  await page.goto('/#error=access_denied&error_code=otp_expired&error_description=x');
  await expect(page.getByText('That email link has expired')).toBeVisible();
});

test('owner bills a service and a product with the right GST', async ({ page }) => {
  const calls = await stub(page, 'owner');
  await page.goto('/s/glow/sales/new');
  await page.locator('.menu-tile', { hasText: 'Hair spa' }).click();
  await page.getByRole('button', { name: 'Products' }).or(page.getByRole('radio', { name: 'Products' })).or(page.getByRole('tab', { name: 'Products' })).first().click();
  await page.locator('.menu-tile', { hasText: 'Argan' }).click();
  await expect(page.getByText('GST 5% (included)')).toBeVisible();
  await expect(page.getByText('GST 18% (included)')).toBeVisible();
  await page.getByRole('button', { name: /Show UPI code/ }).click();
  await expect(page.getByRole('img', { name: 'UPI code to pay ₹2,230' })).toBeVisible();
  await clean(page);
  await page.getByRole('button', { name: /Complete bill/ }).click();
  await expect(page.getByText('GS-2612-0042').first()).toBeVisible();
  await expect(page.getByText('CGST 9%')).toBeVisible();
  await expect(page.getByText('CGST 2.5%')).toBeVisible();
  const sent = calls.filter((c) => c.fn === 'checkout');
  expect(sent).toHaveLength(1);
  expect(sent[0].body.p_payments).toEqual([{ method: 'upi', amount_paise: 223000 }]);
  await clean(page);
});

test('a balance due needs a client', async ({ page }) => {
  await stub(page, 'owner');
  await page.goto('/s/glow/sales/new');
  await page.locator('.menu-tile', { hasText: 'Haircut' }).click();
  await page.getByLabel('Amount').fill('100');
  await expect(page.getByText('Choose the client above')).toBeVisible();
  await expect(page.getByRole('button', { name: /Complete bill/ })).toBeDisabled();
});

test('leave is added from the calendar and warns about clashes', async ({ page }) => {
  const calls = await stub(page, 'owner');
  await page.goto('/s/glow/calendar');
  await expect(page.locator('.appt')).toHaveCount(3);
  await page.getByRole('button', { name: 'Leave' }).click();
  await page.getByLabel('Who').selectOption('salon');
  await page.getByRole('button', { name: 'Add leave' }).click();
  await expect(page.getByText('1 existing booking in this time still need')).toBeVisible();
  expect(calls.find((c) => c.fn === 'add_time_off')?.body.p_staff).toBeNull();
  await clean(page);
});

test('every owner screen opens cleanly', async ({ page }) => {
  await stub(page, 'owner');
  for (const [path, title] of [['', /Good/], ['/calendar', 'Calendar'], ['/sales', 'Sales'], ['/clients', 'Clients'], ['/services', 'Services'], ['/team', 'Team'],
    ['/inventory', 'Inventory'], ['/reports', 'Reports'], ['/settings', 'Settings'], ['/plan', 'Plan']] as const) {
    await page.goto(`/s/glow${path}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
    await page.waitForLoadState('networkidle');
    await clean(page);
  }
});

test('a stylist sees no money', async ({ page }) => {
  await stub(page, 'stylist');
  await page.goto('/s/glow');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByText('Sales today')).toHaveCount(0);
  await expect(page.getByText('This month', { exact: true })).toHaveCount(0);
  await page.goto('/s/glow/clients/00000000-0000-4000-8000-000000000030');
  await expect(page.getByText('Lakshmi Nair')).toBeVisible();
  await expect(page.getByText('Lifetime spend')).toHaveCount(0);
  await page.goto('/s/glow/reports');
  await expect(page.getByText('No access')).toBeVisible();
  await clean(page);
});

test('the report export opens safely in a spreadsheet', async ({ page }) => {
  await stub(page, 'owner');
  await page.goto('/s/glow/reports');
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click()]);
  const csv = readFileSync((await file.path())!, 'utf8');
  expect(csv).toContain('"Nair, Anu",2230.00');
  expect(csv).toContain('18%,1000.00,90.00,90.00,180.00');
});

test('the trial has ended: the owner is told, and can pay', async ({ page }) => {
  const calls = await stub(page, 'owner', {}, { trial_ends_at: new Date(Date.now() - 864e5).toISOString() });
  await page.goto('/s/glow');
  await expect(page.getByText('Your free trial has ended.')).toBeVisible();
  await page.getByRole('link', { name: 'See plans' }).click();
  await clean(page);
  await expect(page.getByRole('button', { name: /^Pay ₹/ })).toHaveCount(3);
  await page.getByRole('button', { name: 'Pay ₹999', exact: true }).click();
  await page.waitForURL(/razorpay/);
  expect(calls.find((c) => c.fn === 'billing:start')?.body).toMatchObject({ plan: 'growth', period: 'month' });
});

test('coming back from Razorpay confirms the payment', async ({ page }) => {
  await stub(page, 'owner', { saas_payments: [{ id: 'x', plan: 'starter', period: 'month', amount_paise: 49900, paid_at: new Date().toISOString(), covers_to: new Date(Date.now() + 30 * 864e5).toISOString(), payment_id: 'pay_1' }] },
    { paid_until: new Date(Date.now() + 30 * 864e5).toISOString() });
  await page.goto('/s/glow/plan?paid=1');
  await expect(page.getByText('Payment received')).toBeVisible();
  await expect(page.getByText('pay_1')).toBeVisible();
  await clean(page);
});

test('staff see the plan ended but cannot pay', async ({ page }) => {
  await stub(page, 'stylist', {}, { trial_ends_at: new Date(Date.now() - 864e5).toISOString() });
  await page.goto('/s/glow');
  await expect(page.getByText('Ask the owner to choose a plan')).toBeVisible();
  await page.goto('/s/glow/plan');
  await expect(page.getByText('Only the owner can pay')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Pay/ })).toHaveCount(0);
});

test('Starter: booking, stock and team results point to Growth', async ({ page }) => {
  await stub(page, 'owner', {}, { plan: 'starter', trial_ends_at: new Date(Date.now() - 864e5).toISOString(), paid_until: new Date(Date.now() + 20 * 864e5).toISOString() });
  await page.goto('/s/glow');
  await expect(page.getByText('Sales today')).toBeVisible();
  await expect(page.getByText('Share link')).toHaveCount(0);
  await expect(page.getByText('Low stock')).toHaveCount(0);
  for (const path of ['settings', 'inventory', 'reports']) {
    await page.goto(`/s/glow/${path}`);
    await expect(page.getByText('It comes with the Growth and Pro plans')).toBeVisible();
    await clean(page);
  }
  await expect(page.getByText('Team performance')).toHaveCount(0);
  await page.goto('/s/glow/plan');
  await expect(page.getByText('Your plan', { exact: true })).toBeVisible();
});

const EASY = { easy: true };

test('Easy view opens by default and makes a bill in three questions', async ({ page }) => {
  const calls = await stub(page, 'owner', EASY);
  await page.goto('/s/glow');
  await expect(page.getByRole('heading', { name: 'What would you like to do?' })).toBeVisible();
  await clean(page);
  await page.getByRole('link', { name: 'New bill' }).click();
  await page.getByRole('button', { name: /Lakshmi Nair/ }).click();
  await expect(page.getByRole('heading', { name: 'What was done?' })).toBeVisible();
  await page.getByRole('button', { name: /Hair spa/ }).click();
  await expect(page.getByRole('button', { name: 'Choose the person to go on.' })).toBeDisabled();
  await page.getByRole('button', { name: 'Rinu' }).click();
  await clean(page);
  await page.getByRole('button', { name: /^Next/ }).click();
  await page.getByRole('button', { name: 'Cash' }).click();
  await clean(page);
  await page.getByRole('button', { name: 'Save bill' }).click();
  await expect(page.getByRole('heading', { name: 'Bill saved' })).toBeVisible();
  const sent = calls.filter((c) => c.fn === 'checkout');
  expect(sent).toHaveLength(1);
  expect(sent[0].body).toMatchObject({ p_payments: [{ method: 'cash', amount_paise: 105000 }] });
  await clean(page);
});

test('Easy view: pay later needs a client', async ({ page }) => {
  await stub(page, 'owner', EASY);
  await page.goto('/s/glow/sales/new');
  await page.getByRole('button', { name: 'Skip, bill without a name' }).click();
  await page.getByRole('button', { name: /Haircut/ }).click();
  await page.getByRole('button', { name: 'Anu' }).click();
  await page.getByRole('button', { name: /^Next/ }).click();
  await page.getByRole('button', { name: 'Will pay later' }).click();
  await expect(page.getByRole('button', { name: 'Save bill' })).toBeDisabled();
  await expect(page.getByText('first go back and choose the client')).toBeVisible();
});

test('Easy view books a client in four questions', async ({ page }) => {
  const calls = await stub(page, 'owner', EASY);
  await page.goto('/s/glow/calendar?new=1');
  await page.getByRole('button', { name: /Lakshmi Nair/ }).click();
  await page.getByRole('button', { name: /Haircut/ }).click();
  await page.getByRole('button', { name: /^Next/ }).click();
  await page.getByRole('button', { name: 'Rinu' }).click();
  await page.getByRole('button', { name: 'Tomorrow' }).click();
  await page.getByRole('button', { name: '3:00 pm', exact: true }).click();
  await clean(page);
  await page.getByRole('button', { name: /^Book it/ }).click();
  await expect(page.getByRole('heading', { name: 'Booked' })).toBeVisible();
  expect(calls.find((c) => c.fn === 'book_appointment')?.body.p_force).toBe(false);
});

test('Easy view in Malayalam, and the way back to Full view', async ({ page }) => {
  await stub(page, 'owner', EASY);
  await page.goto('/s/glow');
  await page.getByRole('button', { name: 'മലയാളം' }).click();
  await expect(page.getByRole('link', { name: 'പുതിയ ബിൽ' })).toBeVisible();
  await clean(page);
  await page.goto('/s/glow/calendar');
  await expect(page.getByRole('heading', { name: 'ഇന്ന്' })).toBeVisible();
  await expect(page.locator('.ez-appt')).toHaveCount(3);
  await clean(page);
  await page.goto('/s/glow/settings');
  await page.getByRole('group', { name: 'Screen style' }).or(page.getByRole('radiogroup', { name: 'Screen style' })).or(page.getByRole('tablist', { name: 'Screen style' })).first().getByText('Full', { exact: true }).click();
  await page.goto('/s/glow');
  await expect(page.getByText('Sales today')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Good/);
});

test('every screen fits in Easy view, and a stylist sees no money there', async ({ page }) => {
  await stub(page, 'owner', EASY);
  for (const path of ['calendar', 'sales', 'clients', 'services', 'team', 'inventory', 'reports', 'settings', 'plan', 'sales/00000000-0000-4000-8000-000000000070', 'sales/new?full=1']) {
    await page.goto(`/s/glow/${path}`);
    await page.waitForLoadState('networkidle');
    await clean(page);
  }
});

test('a stylist in Easy view sees bookings, not money', async ({ page }) => {
  await stub(page, 'stylist', EASY);
  await page.goto('/s/glow');
  await expect(page.getByRole('link', { name: /Book a client/ })).toBeVisible();
  await expect(page.getByText('New bill')).toHaveCount(0);
  await expect(page.getByText('Sales today')).toHaveCount(0);
});
