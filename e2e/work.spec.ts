// The everyday jobs, done the way staff do them, in Easy and Full view and in both languages.
// The words change; what is sent to the database must not.
import { expect, test, type Page } from '@playwright/test';
import { id, stub } from './api';

const errors: string[] = [];
test.beforeEach(({ page }) => { errors.length = 0; page.on('pageerror', (e) => errors.push(e.message)); });
test.afterEach(() => expect(errors).toEqual([]));
const last = (page: Page) => page.locator('.sheet').last();

for (const view of ['easy', 'full'] as const) for (const lang of ['en', 'ml'] as const) test.describe(`${view} ${lang}`, () => {
  const ml = lang === 'ml';
  const start = async (page: Page, path: string, over: Record<string, unknown> = {}) => {
    await page.addInitScript((l) => localStorage.setItem('xs-lang', l), lang);
    const calls = await stub(page, 'owner', { ...(view === 'easy' ? { easy: true } : {}), ...over });
    await page.goto(path);
    return calls;
  };
  const openBooking = async (page: Page, n: number) => {
    await page.locator(view === 'easy' ? '.ez-appt > .ez-row' : '.appt').nth(n).click();
    await expect(last(page).getByText('Lakshmi Nair')).toBeVisible();
  };
  const button = (page: Page, en: string, m: string) => last(page).getByRole('button', { name: ml ? m : en, exact: true });

  test('book', async ({ page }) => {
    const calls = await start(page, '/s/glow/calendar?new=1');
    if (view === 'easy') {
      await page.locator('.ez-row').first().click(); await page.locator('.ez-row').first().click(); await page.locator('.ez-foot button').click();
      await page.locator('.ez-row').nth(1).click(); await page.locator('.ez-days button').nth(2).click(); await page.locator('.ez-times button').first().click(); await page.locator('.ez-foot button').click();
      await expect(page.locator('.ez-done')).toBeVisible();
    } else {
      const sheet = last(page);
      await sheet.getByPlaceholder(ml ? /പേര്/ : 'Search name or phone').fill('Laks'); await sheet.getByRole('button', { name: /Lakshmi Nair/ }).click();
      await sheet.locator('.check-row').first().click(); await sheet.getByLabel(ml ? 'സ്റ്റൈലിസ്റ്റ്' : 'Stylist').selectOption(id(3));
      await sheet.getByRole('button', { name: ml ? 'ബുക്ക് ചെയ്യുക' : 'Book appointment', exact: true }).click();
      await expect(page.getByText(ml ? 'ബുക്ക് ആയി' : 'Appointment booked')).toBeVisible();
    }
    const sent = calls.filter((c) => c.fn === 'book_appointment');
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toMatchObject({ p_salon: id(1), p_client: id(30), p_staff: id(3), p_service_ids: [id(20)], p_appointment: null, p_force: false });
  });

  test('reschedule, and book over a clash', async ({ page }) => {
    const calls = await start(page, '/s/glow/calendar', { book_appointment: new Error('This stylist already has an appointment at that time') });
    await openBooking(page, 0);
    await button(page, 'Reschedule', 'സമയം മാറ്റുക').click();
    await last(page).locator('select').first().selectOption(id(4));
    await last(page).locator('select').nth(1).selectOption('16:00');
    await button(page, 'Save changes', 'സേവ് ചെയ്യുക').click();
    await expect(last(page).getByText(ml ? 'ആ സമയത്ത് വേറെ ബുക്കിങ് ഉണ്ട്.' : 'This stylist already has an appointment at that time')).toBeVisible();
    await button(page, 'Book anyway', 'ഉറപ്പാണ്, ബുക്ക് ചെയ്യുക').click();
    await expect.poll(() => calls.filter((c) => c.fn === 'book_appointment').length).toBe(2);
    const [first, again] = calls.filter((c) => c.fn === 'book_appointment').map((c) => c.body);
    expect(first).toMatchObject({ p_appointment: id(50), p_client: id(30), p_staff: id(4), p_service_ids: [id(20)], p_force: false });
    expect(new Date(first.p_start as string).toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })).toBe('16:00');
    expect(again).toMatchObject({ p_appointment: id(50), p_start: first.p_start, p_force: true });
  });

  test('arrived, no-show and cancel', async ({ page }) => {
    const calls = await start(page, '/s/glow/calendar');
    await openBooking(page, 0);
    await button(page, 'Mark arrived', 'ആൾ എത്തി').click();
    await expect.poll(() => calls.filter((c) => c.fn === 'set_appointment_status').length).toBe(1);
    await button(page, 'Mark no-show', 'ആൾ വന്നില്ല').click();
    await button(page, 'Mark no-show', 'ആൾ വന്നില്ല').click();
    await expect(page.locator('.sheet')).toHaveCount(1);
    await button(page, 'Cancel appointment', 'ബുക്കിങ് ക്യാൻസൽ ചെയ്യുക').click();
    await last(page).locator('input').fill('Travelling');
    await button(page, 'Cancel appointment', 'ബുക്കിങ് ക്യാൻസൽ ചെയ്യുക').click();
    await expect(page.locator('.sheet')).toHaveCount(1);
    expect(calls.filter((c) => c.fn === 'set_appointment_status').map((c) => [c.body.p_appointment, c.body.p_status, c.body.p_reason || null]))
      .toEqual([[id(50), 'arrived', null], [id(50), 'no_show', null], [id(50), 'cancelled', 'Travelling']]);
  });

  test('checkout from a booking makes one bill for that booking', async ({ page }) => {
    const calls = await start(page, '/s/glow/calendar');
    await openBooking(page, 0);
    await button(page, 'Checkout', 'ബിൽ ചെയ്യുക').click();
    await expect(page).toHaveURL(new RegExp(`/sales/new\\?appt=${id(50)}`));
    if (view === 'easy') {
      await page.locator('.ez-foot button').click(); await page.locator('.ez-people .ez-row').first().click(); await page.locator('.ez-foot button').click();
      await expect(page.locator('.ez-done')).toBeVisible();
    } else {
      await expect(page.getByText('Lakshmi Nair').first()).toBeVisible();
      await page.getByRole('button', { name: ml ? 'ബിൽ സേവ് ചെയ്യുക' : /^(Save|Take|Collect|Charge|Complete|Pay)/ }).last().click();
      await expect(page).toHaveURL(new RegExp(`/sales/${id(70)}`));
    }
    const sent = calls.filter((c) => c.fn === 'checkout');
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toMatchObject({ p_client: id(30), p_appointment: id(50) });
    expect((sent[0].body.p_items as object[])).toMatchObject([{ kind: 'service', ref_id: id(20), staff_id: id(2), unit_price_paise: 60000 }]);
  });

  test('collect a balance and void a bill', async ({ page }) => {
    const calls = await start(page, `/s/glow/sales/${id(70)}`, { invoice: { status: 'partial', paid_paise: 100000 } });
    await page.getByRole('button', { name: ml ? '₹1,230 വാങ്ങുക' : 'Collect ₹1,230' }).click();
    await last(page).locator('select').selectOption('cash');
    await button(page, 'Record payment', 'സേവ് ചെയ്യുക').click();
    await expect(page.locator('.sheet')).toHaveCount(0);
    await page.getByRole('button', { name: ml ? 'ബിൽ റദ്ദാക്കുക' : 'Void bill' }).click();
    await expect(button(page, 'Void bill', 'ബിൽ റദ്ദാക്കുക')).toBeDisabled(); // a reason is needed
    await last(page).locator('input').fill('Wrong service');
    await button(page, 'Void bill', 'ബിൽ റദ്ദാക്കുക').click();
    await expect(page.locator('.sheet')).toHaveCount(0);
    expect(calls.find((c) => c.fn === 'add_payment')?.body).toMatchObject({ p_invoice: id(70), p_method: 'cash', p_amount_paise: 123000 });
    expect(calls.find((c) => c.fn === 'void_invoice')?.body).toMatchObject({ p_invoice: id(70), p_reason: 'Wrong service' });
  });

  test('the printed bill and the message to the client stay in English', async ({ page }) => {
    await start(page, `/s/glow/sales/${id(70)}`);
    await expect(page.locator('.receipt')).toBeVisible();
    expect(decodeURIComponent((await page.locator('a[href^="https://wa.me"]').getAttribute('href'))!)).toContain('Total: ₹2,230');
    await page.emulateMedia({ media: 'print' });
    const paper = await page.locator('.receipt').innerText();
    for (const words of ['Tax invoice', 'Billed to', 'Subtotal', 'CGST', 'Total', 'Thank you!']) expect(paper).toContain(words);
    expect(paper).not.toMatch(/[ഀ-ൿ]/);
  });
});
