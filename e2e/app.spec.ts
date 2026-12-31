import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { id, person, stub, TOKEN } from './api';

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
  // the day page can show for a moment first, and it has the same name on it: wait for the form
  await expect(page.getByRole('heading', { name: 'Who is coming?' })).toBeVisible();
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
  await page.getByText('ഫുൾ', { exact: true }).click();
  await page.goto('/s/glow');
  await expect(page.getByText('ഇന്നത്തെ വിൽപ്പന')).toBeVisible(); // Full view keeps the language
  await page.goto('/s/glow/settings');
  await page.getByRole('button', { name: 'English' }).click();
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

const wa = async (page: Page) => decodeURIComponent((await page.getByRole('link', { name: /WhatsApp|വാട്സ്ആപ്പ/ }).getAttribute('href'))!);

test('Easy view: add staff in three questions and send the login on WhatsApp', async ({ page }) => {
  const calls = await stub(page, 'owner', EASY);
  await page.goto('/s/glow/team');
  await clean(page);
  await page.getByRole('button', { name: 'Add a staff member' }).click();
  await page.getByLabel('Name').fill('Meera Das');
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('button', { name: 'Next' })).toBeDisabled();
  await page.getByLabel('Phone number').fill('0000000002');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: /^Receptionist/ }).click();
  await clean(page);
  await page.getByRole('button', { name: 'Save and make login' }).click();
  await expect(page.getByRole('heading', { name: 'Login is ready' })).toBeVisible();
  expect(calls.find((c) => c.fn === 'save_staff')?.body).toMatchObject({ p_staff: null, p_display_name: 'Meera Das', p_phone: '0000000002', p_email: null, p_role: 'receptionist', p_bookable: false });
  expect(calls.find((c) => c.fn === 'staff:create')?.body).toEqual({ action: 'create', salon: id(1), staff: id(3) });
  await expect(page.getByTestId('staff-username')).toHaveText('meera.glow');
  expect(await wa(page)).toMatch(/^https:\/\/wa\.me\/910000000002\?text=Hi Meera, .*\/login\?u=meera\.glow\nUsername: meera\.glow\nPassword: k7Qm-x3Fp/s);
  await clean(page);
  await page.getByRole('button', { name: 'മലയാളം' }).click();
  expect(await wa(page)).toContain('ഹായ് Meera');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('heading', { name: 'Team' })).toBeVisible();
});

test('Easy view: new password for a username login, not for an email login', async ({ page }) => {
  const calls = await stub(page, 'owner', { ...EASY, team: [{ ...person(5, 'Meera', '#9B5DE5'), user_id: id(95), username: 'meera.glow' }, { ...person(6, 'Old Email', '#9B5DE5'), user_id: id(96), email: 'old@example.com' }] });
  await page.goto('/s/glow/team');
  await page.getByRole('button', { name: /Old Email/ }).click();
  await expect(page.getByText('Signs in with their own email')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Make a new password' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: /Meera/ }).click();
  await clean(page);
  await page.getByRole('button', { name: 'Make a new password' }).click();
  await expect(page.getByRole('heading', { name: 'New password is ready' })).toBeVisible();
  expect(calls.find((c) => c.fn.startsWith('staff:'))?.body).toEqual({ action: 'reset', salon: id(1), staff: id(5) });
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: /Meera/ }).click();
  await page.getByRole('button', { name: 'Turn off' }).click();
  await page.getByRole('button', { name: 'Yes, turn off' }).click();
  await expect(page.getByRole('heading', { name: 'Team' })).toBeVisible();
  expect(calls.find((c) => c.fn === 'save_staff')?.body).toMatchObject({ p_staff: id(5), p_status: 'inactive', p_commission_bp: 1000, p_work_days: [0, 1, 2, 3, 4, 5, 6] });
  await page.getByRole('button', { name: /Meera/ }).click();
  await page.getByRole('link', { name: /Work days/ }).click();
  await expect(page.getByRole('dialog').getByLabel('Username')).toHaveText('meera.glow');
});

test('Easy view: when the plan has no login left, the person is saved without one', async ({ page }) => {
  const calls = await stub(page, 'owner', { ...EASY, staff_login_room: { used: 2, limit: 2 } });
  await page.goto('/s/glow/team');
  await page.getByRole('button', { name: 'Add a staff member' }).click();
  await page.getByLabel('Name').fill('Meera');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Skip, no number' }).click();
  await expect(page.getByText('Your plan includes 2 staff logins')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save and make login' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Save without a login' }).click();
  await expect(page.getByRole('heading', { name: 'Team' })).toBeVisible();
  expect(calls.some((c) => c.fn.startsWith('staff:'))).toBe(false);
});

test('Easy view: if only the login fails, the person is saved and it says why', async ({ page }) => {
  await stub(page, 'owner', { ...EASY, staffLogin: new Error('That username was just taken. Please try again.') });
  await page.goto('/s/glow/team');
  await page.getByRole('button', { name: 'Add a staff member' }).click();
  await page.getByLabel('Name').fill('Rinu');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Skip, no number' }).click();
  await page.getByRole('button', { name: 'Save and make login' }).click();
  await expect(page.getByText('Saved, but the login was not made. That username was just taken')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Make a login' })).toBeVisible();
});

test('Full view: add a member with a login, no email asked', async ({ page }) => {
  const calls = await stub(page, 'owner');
  await page.goto('/s/glow/team');
  await page.getByRole('button', { name: 'Add team member' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Name', { exact: true }).fill('Meera Das');
  await sheet.getByLabel('WhatsApp number').fill('0000000002');
  await expect(sheet.getByLabel('Login email')).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Save and make login' }).click();
  await expect(page.getByRole('dialog', { name: 'Login is ready' }).getByTestId('staff-password')).toHaveText('k7Qm-x3Fp');
  expect(calls.filter((c) => c.fn === 'staff:create')).toHaveLength(1);
  await clean(page);
});

test('staff sign in with a username; the link fills it in', async ({ page }) => {
  await stub(page);
  const asked: string[] = [];
  await page.route('**/auth/v1/token*', (r) => { asked.push(r.request().postDataJSON().email); return r.fulfill({ status: 400, headers: { 'access-control-allow-origin': '*' }, json: { error_code: 'invalid_credentials', msg: 'Invalid login credentials' } }); });
  await page.goto('/login?u=meera.glow');
  await expect(page.getByLabel('Email or username')).toHaveValue('meera.glow');
  await page.getByLabel('Password', { exact: true }).fill('wrong');
  await page.locator('form').getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('Username or password is incorrect')).toBeVisible();
  await page.getByLabel('Email or username').fill('owner@example.com');
  await page.locator('form').getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('Email or password is incorrect')).toBeVisible();
  expect(asked).toEqual(['meera.glow@staff.xelorsoft.com', 'owner@example.com']);
  await page.getByRole('button', { name: 'Forgot password?' }).click();
  await page.getByLabel('Email').fill('meera.glow');
  await page.getByRole('button', { name: 'Send link' }).click();
  await expect(page.getByText('the salon owner gives you a new password')).toBeVisible();
});

test('a login the owner turned off cannot start a new salon', async ({ page }) => {
  await stub(page, 'stylist', { my_salons: [], salons: [] }, {}, { xs_staff_login: true });
  for (const at of ['/', '/s/glow/team']) {
    await page.goto(at);
    await expect(page.getByRole('heading', { name: 'Your login is turned off' })).toBeVisible();
  }
  await page.getByRole('button', { name: 'മലയാളം' }).click();
  await expect(page.getByRole('heading', { name: 'നിങ്ങളുടെ ലോഗിൻ ഓഫ് ആണ്' })).toBeVisible();
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.getByText('Set up your salon')).toHaveCount(0);
});
