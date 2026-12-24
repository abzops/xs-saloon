// Nothing may be cut off, wider than the screen, overlapping, or hidden behind the bottom menu, with long names too:
// phone, tablet and laptop, English and Malayalam, normal and large text.
import { expect, test, type Page } from '@playwright/test';
import { id, person, stub } from './api';

const SIZES = [{ name: 'phone', width: 360, height: 740 }, { name: 'tablet', width: 820, height: 1180 }, { name: 'laptop', width: 1366, height: 800 }];
const SHOTS = process.env.SHOTS; // folder for screenshots
const meera = { ...person(5, 'Meera Das', '#9B5DE5'), user_id: id(95), username: 'meera.glow', phone: '+910000000002' };
const byEmail = { ...person(6, 'Old Email', '#9B5DE5'), user_id: id(96), email: 'old@example.com' };

/** Problems on the current screen. `width` is the real screen: a phone browser widens its own measure when a page is too wide. */
const problems = (page: Page, width: number) => page.evaluate((width) => {
  const out: string[] = [];
  const top = document.querySelector('.sheet') ?? document.body;
  const name = (e: Element) => `${e.tagName.toLowerCase()}.${String(e.getAttribute('class') ?? '')} "${(e.textContent ?? '').trim().slice(0, 40)}"`;
  const shown = [...top.querySelectorAll<HTMLElement>('*')].filter((e) => {
    const r = e.getBoundingClientRect();
    return r.width > 1 && r.height > 1 && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !e.closest('.sr-only, svg');
  });
  for (const e of shown) {
    const r = e.getBoundingClientRect();
    if (r.right > width + 1 || r.left < -1) out.push(`off screen (${Math.round(r.left)} to ${Math.round(r.right)} of ${width}): ${name(e)}`);
    const css = getComputedStyle(e);
    if (css.overflowX !== 'visible' && css.overflowX !== 'auto' && e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0) out.push(`text cut: ${name(e)}`);
    // text that sticks out of its own button
    if (e.matches('button, a.btn')) {
      const range = document.createRange(); range.selectNodeContents(e);
      for (const t of range.getClientRects()) if (t.width > 1 && (t.right > r.right + 1 || t.left < r.left - 1 || t.bottom > r.bottom + 2 || t.top < r.top - 2)) { out.push(`text outside its button: ${name(e)}`); break; }
    }
  }
  // a word is never split over two lines (a username may turn after its dot)
  const words = document.createTreeWalker(top, NodeFilter.SHOW_TEXT);
  for (let n = words.nextNode(); n; n = words.nextNode()) {
    const e = n.parentElement!;
    if (!e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || e.closest('.sr-only, svg, option, textarea, script, style')) continue;
    for (const m of (n.textContent ?? '').matchAll(/[^\s.,:;/@?=·–—-]{2,}/g)) {
      const range = document.createRange(); range.setStart(n, m.index); range.setEnd(n, m.index + m[0].length);
      const tops = [...range.getClientRects()].filter((r) => r.width > 0.5).map((r) => r.top);
      if (tops.length && Math.max(...tops) - Math.min(...tops) > 6) out.push(`word split: "${m[0]}" in ${name(e)}`);
    }
  }
  // the hint in an empty box is readable to its end
  const pen = document.createElement('canvas').getContext('2d')!;
  for (const e of top.querySelectorAll<HTMLInputElement>('input[placeholder]')) {
    if (e.value || !e.checkVisibility()) continue;
    const css = getComputedStyle(e); pen.font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
    if (pen.measureText(e.placeholder).width > e.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight) + 1) out.push(`hint cut: "${e.placeholder}"`);
  }
  // icons keep their size, and text keeps off icons, other text and the button's edge
  const texts = (row: Element) => {
    const found: { of: Element; r: DOMRect }[] = [];
    const walk = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!n.textContent?.trim() || !n.parentElement!.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const range = document.createRange(); range.selectNodeContents(n);
      for (const r of range.getClientRects()) if (r.width > 1) found.push({ of: n.parentElement!, r });
    }
    return found;
  };
  for (const row of [...top.querySelectorAll('button, a, .item, .detail-head, .ez-day, .total-line, .check-row, .picked, .segmented, .r-head, .page-head, .ez-top')]) {
    if (!row.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const icons = [...row.querySelectorAll('svg.lucide')].map((e) => ({ e, r: e.getBoundingClientRect() }));
    for (const i of icons) if (i.r.width < Number(i.e.getAttribute('width')) - 1) out.push(`icon squeezed to ${Math.round(i.r.width)} px: ${name(row)}`);
    const all = texts(row);
    const meet = (a: DOMRect, b: DOMRect) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 8;
    if (all.some((a) => icons.some((i) => meet(a.r, i.r)))) out.push(`text over an icon: ${name(row)}`);
    const inline = (e: Element) => getComputedStyle(e).display === 'inline';
    if (all.some((a, i) => all.some((b, j) => j > i && a.of !== b.of && !inline(a.of) && !inline(b.of) && !a.of.contains(b.of) && !b.of.contains(a.of)
      && Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left) > -4 && Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) > 8))) out.push(`texts touch: ${name(row)}`);
    if (all.some((a, i) => all.some((b, j) => j > i && a.of !== b.of && !a.of.contains(b.of) && !b.of.contains(a.of) && meet(a.r, b.r)))) out.push(`text over text: ${name(row)}`);
    const box = row.getBoundingClientRect();
    if (row.matches('.btn.block') && all.some((a) => a.r.left < box.left + 7 || a.r.right > box.right - 7)) out.push(`text touches the button's edge: ${name(row)}`);
  }
  // the whole side menu is on the screen, down to Sign out
  const side = document.querySelector('.sidebar');
  if (side?.checkVisibility() && side.scrollHeight > side.clientHeight + 1) out.push('the end of the side menu is off the screen');
  for (const box of top.querySelectorAll('.card, .segmented, .list, .svc-pick, .picked, .notice, .cred, .ez-row:not(.ez-appt .ez-row), .ez-tile')) {
    if (!box.checkVisibility()) continue;
    const b = box.getBoundingClientRect(), t = texts(box).find((x) => x.r.right > b.right - 2 || x.r.left < b.left + 2);
    if (t) out.push(`text at the edge of its box: "${t.of.textContent?.slice(0, 30)}" in ${name(box)}`);
  }
  // round buttons stay round
  for (const e of shown.filter((x) => x.matches('.icon-btn, .avatar'))) { const r = e.getBoundingClientRect(); if (Math.abs(r.width - r.height) > 2) out.push(`not round (${Math.round(r.width)} by ${Math.round(r.height)}): ${name(e)}`); }
  // every button and warning can be brought fully clear of the bottom menu
  for (const e of shown.filter((x) => x.matches('button, a.btn, .notice') && !x.closest('.tabbar, .sidebar, .ez-foot'))) {
    const covered = () => { const r = e.getBoundingClientRect(); return [r.top + 3, r.bottom - 3].some((y) => document.elementFromPoint(r.left + r.width / 2, y)?.closest('.tabbar, .ez-foot')); };
    e.scrollIntoView({ block: 'center' });
    if (covered()) window.scrollBy(0, e.getBoundingClientRect().top - 80); // the bar at the bottom can be tall: move it up under the top bar
    if (covered()) out.push(`behind the bottom menu: ${name(e)}`);
  }
  window.scrollTo(0, 0); top.scrollTo?.(0, 0);
  return [...new Set(out)];
}, width);

test.describe('layout', () => {
  test.beforeEach(({ page: _ }, info) => { test.skip(info.project.name !== 'laptop', 'sets its own screen sizes'); });
  for (const size of SIZES) for (const lang of ['en', 'ml'] as const) for (const text of ['normal', 'large'] as const) test.describe(`${size.name} ${lang} ${text} text`, () => {
    test.use({ viewport: { width: size.width, height: size.height }, isMobile: size.name === 'phone', hasTouch: size.name !== 'laptop' });
    const open = async (page: Page, over: Record<string, unknown> = {}, path = '/s/glow/team') => {
      await page.addInitScript((l) => localStorage.setItem('xs-lang', l), lang);
      // what the phone's own "larger text" setting does: 16 → 21 px
      if (text === 'large') await (await page.context().newCDPSession(page)).send('Page.setFontSizes', { fontSizes: { standard: 21, fixed: 17 } });
      await stub(page, 'owner', { easy: true, team: [meera, byEmail], ...over });
      await page.goto(path);
    };
    const check = async (page: Page, screen: string, scrolled = false) => { // scrolled: the person has moved down this page themselves
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(size.name === 'phone' ? 500 : 250);
      const h1 = (await page.locator('.main h1').count()) ? await page.locator('.main h1').first().boundingBox() : null, bar = page.locator('.topbar');
      if (h1 && !scrolled && (await bar.isVisible()) && !(await page.locator('.sheet').count())) {
        const b = (await bar.boundingBox())!;
        expect.soft(h1.y, `${screen}: heading is behind the top bar`).toBeGreaterThanOrEqual(b.y + b.height - 1);
      }
      // boxes side by side are the same height
      expect.soft(await page.locator('.grid-2').evaluateAll((rows) => rows.filter((g) => {
        const boxes = [...g.querySelectorAll('.input')].map((i) => i.getBoundingClientRect());
        return new Set(boxes.map((x) => Math.round(x.height))).size > 1;
      }).map((g) => (g.textContent ?? '').slice(0, 40))), `${screen}: boxes of different height`).toEqual([]);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${size.name}-${lang}-${text}-${screen}.png` });
      if (SHOTS) { // and the rest of a long page or popup
        const more = await page.evaluate(() => { const s = [...document.querySelectorAll('.sheet')].at(-1), at = window.scrollY; if (s) { if (s.scrollHeight <= s.clientHeight + 40) return null; s.scrollTo(0, 99999); } else { if (document.documentElement.scrollHeight <= window.innerHeight + 60) return null; window.scrollTo(0, 99999); } return at; });
        if (more !== null) { await page.waitForTimeout(150); await page.screenshot({ path: `${SHOTS}/${size.name}-${lang}-${text}-${screen}-end.png` }); await page.evaluate((y) => { window.scrollTo(0, y); [...document.querySelectorAll('.sheet')].at(-1)?.scrollTo(0, 0); }, more); }
      }
      expect.soft(await problems(page, size.width), screen).toEqual([]);
    };
    const go = (page: Page) => page.locator('.ez .btn.primary');

    test('menu', async ({ page }) => {
      await open(page, {}, '/s/glow');
      if (size.name === 'phone') await page.locator('.tabbar button').click();
      const menu = page.locator(size.name === 'phone' ? '.sheet' : '.sidebar');
      await menu.locator('a').nth(3).waitFor();
      if (lang === 'ml') { // salon and product names stay in English
        const said = (await menu.locator('.nav-label, .title, h2, .appearance-row').allTextContents()).join(' ');
        expect(said).not.toMatch(/[A-Za-z]{3,}/);
        expect(await menu.locator('a').evaluateAll((all) => all.map((a) => a.getAttribute('title') ?? '').join(' '))).not.toMatch(/[A-Za-z]{3,}/);
      }
      await check(page, '18-menu');
    });

    test('Easy view', async ({ page }) => {
      await open(page);
      await page.getByText('Meera Das').waitFor(); await check(page, '01-team');
      await go(page).click(); await page.locator('input').fill('Meera Das'); await check(page, '02-name');
      await go(page).click(); await page.locator('input').fill('0000000002'); await check(page, '03-number');
      await go(page).click(); await page.locator('.ez-row').first().waitFor(); await check(page, '04-job');
      await go(page).click(); await page.getByTestId('staff-password').waitFor(); await check(page, '05-login-ready');
      // the warning is seen without scrolling, above the WhatsApp button, and the menu is out of the way
      const warning = page.locator('.notice.warn');
      await expect.soft(warning).toBeInViewport({ ratio: 1 });
      const [warn, send] = [await warning.boundingBox(), await page.locator('a[href^="https://wa.me"]').boundingBox()];
      expect.soft(warn!.y).toBeLessThan(send!.y);
      // nothing is fixed over the buttons; Done comes last, under the language choice
      await expect.soft(page.locator('.tabbar')).toBeHidden();
      await expect.soft(page.locator('.ez-foot')).toHaveCount(0);
      const done = page.locator('.ez > .ez-foot button, .ez > button.block');
      expect.soft((await done.boundingBox())!.y).toBeGreaterThan((await page.locator('.ez .segmented').boundingBox())!.y);
      await done.click();
      await page.getByText('Meera Das').click(); await page.locator('.cred').waitFor(); await check(page, '06-person');
      await page.locator('.ez .btn.ghost').click(); await check(page, '07-turn-off'); await expect.soft(page.locator('.tabbar')).toBeHidden();
      await page.locator('.ez .stack .btn:not(.danger)').click();
      await go(page).click(); await page.getByTestId('staff-password').waitFor(); await check(page, '08-new-password');
      await page.goto('/s/glow/team'); await page.getByText('Old Email').click(); await page.locator('.ez-top').waitFor(); await check(page, '09-own-email');
    });
    test('Easy view: plan full, no number, login failed', async ({ page }) => {
      await open(page, { staff_login_room: { used: 2, limit: 2 } });
      const add = async () => { await go(page).click(); await page.locator('input').fill('Rinu'); await go(page).click(); await page.locator('.ez .btn.ghost').click(); };
      await add(); await page.locator('.notice').waitFor(); await check(page, '10-plan-full');
      await page.unrouteAll({ behavior: 'ignoreErrors' });
      await stub(page, 'owner', { easy: true, staffLogin: new Error('That username was just taken. Please try again.') });
      await page.goto('/s/glow/team'); await add(); await go(page).click();
      await page.locator('.notice.bad').waitFor(); await check(page, '11-login-failed');
      if (lang === 'ml') expect.soft(await page.locator('.notice.bad').innerText()).not.toMatch(/[A-Za-z]/);
    });
    test('Full view', async ({ page }) => {
      await open(page, { easy: false });
      await page.getByText('Meera Das').waitFor(); await check(page, '12-full-team');
      await page.getByRole('button', { name: 'Add team member' }).click();
      await page.getByRole('dialog').getByLabel('Name', { exact: true }).fill('Meera Das'); await page.waitForTimeout(400); await check(page, '13-full-add');
      await page.getByRole('button', { name: 'Save and make login' }).click(); await page.getByTestId('staff-password').waitFor(); await page.waitForTimeout(400); await check(page, '14-full-login-ready');
      await page.goto('/s/glow/team?p=' + id(5)); await page.getByRole('dialog').waitFor(); await page.waitForTimeout(400); await check(page, '15-full-person');
    });
    test('sign-in page', async ({ page }) => {
      await page.addInitScript((l) => localStorage.setItem('xs-lang', l), lang);
      if (text === 'large') await (await page.context().newCDPSession(page)).send('Page.setFontSizes', { fontSizes: { standard: 21, fixed: 17 } });
      await stub(page); await page.goto('/login?u=meera.glow'); await page.locator('form').waitFor(); await check(page, '16-sign-in');
    });
    test('login turned off', async ({ page }) => {
      await page.addInitScript((l) => localStorage.setItem('xs-lang', l), lang);
      if (text === 'large') await (await page.context().newCDPSession(page)).send('Page.setFontSizes', { fontSizes: { standard: 21, fixed: 17 } });
      await stub(page, 'stylist', { easy: true, my_salons: [], salons: [] }, {}, { xs_staff_login: true });
      await page.goto('/s/glow/team'); await page.locator('.ios-titles h1').waitFor(); await expect.soft(page.getByText('നിങ്ങളുടെ ലോഗിൻ ഓഫ് ആണ്')).toBeVisible(); await check(page, '17-turned-off');
      const mid = await page.locator('.ios-auth-col').evaluate((e) => { const r = e.getBoundingClientRect(); return (r.top + r.bottom) / 2 / window.innerHeight; });
      if (size.name !== 'phone' || text === 'normal') { expect.soft(mid, 'in the middle of the page').toBeGreaterThan(0.4); expect.soft(mid).toBeLessThan(0.6); }
    });
    // ───── Everyday work, with long names. The numbers are QA's list of 24 Dec. ─────
    const LONG = {
      salon: { name: 'Glow Beauty Studio' }, client: { full_name: 'Aleyamma Kuruvilla Unnikrishnan', visit_count: 1, notes: null }, me: { display_name: 'Suresh Kumar', username: null },
      team: [{ ...person(5, 'Sreelakshmi Unnikrishnan', '#9B5DE5'), user_id: id(95), username: 'sreelakshmi.glow4', phone: '+910000000002' }, person(6, 'Bindu Raj', '#9B5DE5')],
      appts: [{ status: 'booked' }, { status: 'arrived' }, { status: 'confirmed', source: 'walk_in', start_at: `${new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())}T12:00:00+05:30` }],
      services: [['Haircut', 45, 60000], ['Bridal makeup with hairstyling', 180, 1800000]].map(([name, d, p], i) => ({ id: id(20 + i), salon_id: id(1), category_id: id(10), name, description: null, duration_min: d, price_paise: p, gender: 'unisex', online_bookable: true, sort: i, status: 'active' })),
    };
    // Names, brands and tax words may stay in English letters; nothing else may.
    const NAMES = /Glow Beauty Studio|Glow Studio|Aleyamma Kuruvilla Unnikrishnan|Aleyamma|Suresh Kumar|Sreelakshmi Unnikrishnan|Bindu Raj|Rinu|Sajith|sreelakshmi\.glow4|Bridal makeup with hairstyling|Haircut|Hair spa|Hair|Argan oil shampoo|Main Street|GS-2612-0042|UPI|GPay|PhonePe|GST|CGST|SGST|XS Salon by Xelorsoft|XS Salon|English|Username|Password|\b[ap]m\b/gi;
    const malayalam = async (page: Page, where: string, screen: string) => {
      if (lang === 'ml') expect.soft((await page.locator(where).last().innerText()).replace(/^[A-Z]{1,2}$/gm, '').replace(NAMES, '').match(/[A-Za-z][A-Za-z ’']+/g) ?? [], `${screen}: English words (11)`).toEqual([]);
    };
    /** The message is on the screen without scrolling, and nothing lies over it. */
    const seen = async (page: Page, at: string, what: string) => {
      const m = page.locator(at).last();
      await m.waitFor(); await page.waitForTimeout(300);
      expect.soft(await m.evaluate((e) => {
        const r = e.getBoundingClientRect();
        return r.top >= 0 && r.bottom <= window.innerHeight + 1 && [r.top + 4, (r.top + r.bottom) / 2, r.bottom - 4].every((y) => e.contains(document.elementFromPoint(r.left + r.width / 2, y)));
      }), what).toBe(true);
    };
    const ENDED = new Error('Your plan has ended, so changes are paused. The owner can choose a plan in Settings.');

    test('home, with a long name coming up', async ({ page }) => {
      await open(page, LONG, '/s/glow');
      await page.locator('.ez-row').first().waitFor(); await check(page, '20-home'); await malayalam(page, '.main', '20-home');
      await page.locator('h2').last().scrollIntoViewIfNeeded(); if (SHOTS) { await page.locator('.ez-row').first().scrollIntoViewIfNeeded(); await page.screenshot({ path: `${SHOTS}/${size.name}-${lang}-${text}-20b-coming-up.png` }); }
    });
    test('book a client', async ({ page }) => {
      await open(page, LONG, '/s/glow/calendar?new=1');
      await page.locator('.ez-row').first().waitFor(); await check(page, '21-book-who'); await malayalam(page, '.main', '21-book-who');
      await page.locator('.ez-row').first().click(); await page.locator('.ez-row').nth(1).click(); await check(page, '22-book-what');
      await page.locator('.ez-foot button').click(); await check(page, '23-book-person');
      await page.locator('.ez-row').nth(1).click(); await page.locator('.ez-days button').nth(3).click(); await page.locator('.ez-times button').first().click(); await check(page, '24-book-time', true);
      // the day and time stand on their own line under the words
      const lines = await page.locator('.ez-foot .ez-go').evaluate((b) => { const n = b.querySelector('.num')!.getBoundingClientRect(), r = document.createRange(); r.selectNode([...b.childNodes].find((x) => !(x as Element).matches?.('.num'))!); return { words: r.getBoundingClientRect().bottom, time: n.top }; });
      expect.soft(lines.time, 'day and time on their own line (1)').toBeGreaterThanOrEqual(lines.words - 3);
      await page.locator('.ez-foot .ez-go').click(); await page.locator('.ez-done').waitFor(); await check(page, '25-book-done');
    });
    test('booking refused: the reason is seen', async ({ page }) => {
      await open(page, { ...LONG, book_appointment: ENDED }, '/s/glow/calendar?new=1');
      await page.locator('.ez-row').first().click(); await page.locator('.ez-row').first().click(); await page.locator('.ez-foot button').click(); await page.locator('.ez-row').first().click();
      await page.locator('.ez-days button').nth(3).click(); await page.locator('.ez-times button').last().click(); await page.locator('.ez-foot .ez-go').click();
      await seen(page, '.main .ez .notice', 'the reason a booking failed is hidden (9)'); await check(page, '26-book-refused', true); await malayalam(page, '.ez .notice', '26-book-refused');
    });
    test('day page and the booking popup', async ({ page }) => {
      await open(page, LONG, '/s/glow/calendar');
      await page.locator('.ez-appt').first().waitFor(); await check(page, '27-day'); await malayalam(page, '.main', '27-day');
      await expect.soft(page.locator('.ez-day p'), 'date and number of bookings apart (12)').toHaveCount(2);
      for (const [n, at] of [[2, '28-popup-booked'], [1, '29-popup-arrived']] as const) {
        await page.locator('.ez-appt > .ez-row').nth(n).click(); await page.locator('.sheet').waitFor(); await page.waitForTimeout(400); await check(page, at); await malayalam(page, '.sheet', at);
        await expect.soft(page.locator('.sheet'), '1 visit (11)').not.toContainText('1 visits');
        if (n === 2) {
          await page.locator('.sheet .btn.danger').click(); await page.locator('.sheet').nth(1).waitFor(); await page.waitForTimeout(400); await malayalam(page, '.sheet', '30-cancel');
          if (SHOTS) await page.screenshot({ path: `${SHOTS}/${size.name}-${lang}-${text}-30-cancel.png` });
          await page.locator('.sheet').nth(1).locator('[data-close]').click(); await expect(page.locator('.sheet')).toHaveCount(1);
          await page.locator('.sheet .btn:has(.lucide-pencil)').click(); await page.locator('.sheet form').waitFor(); await page.waitForTimeout(500); await check(page, '31-reschedule'); await malayalam(page, '.sheet', '31-reschedule');
        }
        await page.locator('.sheet [data-close]').click(); await expect(page.locator('.sheet')).toHaveCount(0); await page.waitForTimeout(150);
      }
      await page.locator('.ez > .btn.ghost').click(); await page.locator('.sheet').waitFor(); await page.waitForTimeout(400); await check(page, '32-leave'); await malayalam(page, '.sheet', '32-leave');
    });
    test('bill, UPI, discount and the bill page', async ({ page }) => {
      await open(page, LONG, '/s/glow/sales/new');
      await page.locator('.ez-row').first().click(); await page.locator('.ez-row').nth(1).click(); await page.locator('.ez-people .ez-row').first().click(); await check(page, '33-bill-what', true); await malayalam(page, '.main', '33-bill-what');
      await page.locator('.ez-foot button').click(); await page.locator('.ez-people .ez-row').nth(1).click(); await page.locator('.ez > .btn.ghost').first().click(); await page.locator('.ez .field input').fill('50');
      await check(page, '34-pay-upi', true); await malayalam(page, '.main', '34-pay-upi');
      await expect.soft(page.locator('.total-line').nth(1), 'the discount line names the discount').toContainText(lang === 'ml' ? /^ഡിസ്കൗണ്ട്−/ : /^Discount−/);
      await page.locator('.ez-foot button').click(); await page.locator('.ez-done').waitFor(); await check(page, '35-bill-saved');
      await page.locator('.ez-done a').first().click(); await page.locator('.receipt').waitFor(); await check(page, '36-bill-page'); await malayalam(page, '.main', '36-bill-page');
    });
    test('bill page with money still to come', async ({ page }) => {
      await open(page, { ...LONG, invoice: { status: 'partial', paid_paise: 100000, discount_paise: 5000 } }, `/s/glow/sales/${id(70)}`);
      await page.locator('.receipt').waitFor(); await check(page, '37-bill-due'); await malayalam(page, '.main', '37-bill-due');
      await page.locator('.no-print .btn.primary').first().click(); await page.locator('.sheet').waitFor(); await page.waitForTimeout(400); await check(page, '38-collect'); await malayalam(page, '.sheet', '38-collect');
    });
    test('after the plan ends, the reason is seen', async ({ page }) => {
      await open(page, { ...LONG, checkout: ENDED, save_staff: ENDED }, '/s/glow/sales/new');
      await page.locator('.ez .btn.ghost').click(); await page.locator('.ez-row').first().click(); await page.locator('.ez-people .ez-row').first().click(); await page.locator('.ez-foot button').click();
      await page.locator('.ez-people .ez-row').nth(3).click(); await seen(page, '.ez .notice.warn', 'why "pay later" cannot be saved is hidden (9)'); await check(page, '39-later-no-client', true);
      await page.locator('.ez-people .ez-row').nth(0).click(); await page.locator('.ez-foot button').click();
      await seen(page, '.ez .notice.bad', 'the reason a bill was not saved is hidden (9)'); await check(page, '40-ended-bill', true); await malayalam(page, '.ez .notice.bad', '40-ended-bill');
      await page.goto('/s/glow/team'); await go(page).click(); await page.locator('input').fill('Rinu'); await go(page).click(); await page.locator('.ez .btn.ghost').click(); await go(page).click();
      await seen(page, '.ez .notice.bad', 'the reason a login was not made is hidden (9)'); await check(page, '41-ended-staff', true);
    });
    test('team: long names, long username, login failed twice', async ({ page }) => {
      await open(page, { ...LONG, staffLogin: new Error('The login could not be made. Please try again.') });
      await page.locator('.ez-row').first().waitFor(); await check(page, '42-team-long');
      await page.getByText('Sreelakshmi').click(); await page.locator('.cred').waitFor(); await check(page, '43-long-username');
      await page.locator('.ez-top .btn').click(); await page.getByText('Bindu Raj').click(); await go(page).click();
      await seen(page, '.ez .notice.bad', 'the login problem is hidden (9)'); await check(page, '44-login-failed-again');
      await expect.soft(page.locator('.ez .notice.bad'), 'says what failed (12)').toContainText(lang === 'ml' ? 'ലോഗിൻ' : 'login');
      await page.goto('/s/glow/team'); await go(page).click(); await page.locator('input').fill('Rinu'); await go(page).click(); await page.locator('.ez .btn.ghost').click(); await go(page).click();
      await page.locator('.ez .notice.bad').waitFor(); expect.soft((await page.locator('.ez .notice.bad').innerText()).match(/login|ലോഗിൻ/g), 'said once').toHaveLength(1);
      await page.goto(`/s/glow/team?full=1&p=${id(6)}`); await page.locator('.sheet').waitFor(); await page.waitForTimeout(400); await check(page, '45-edit-person');
      await page.locator('.sheet .btn.block').first().scrollIntoViewIfNeeded(); if (SHOTS) await page.screenshot({ path: `${SHOTS}/${size.name}-${lang}-${text}-45b-edit-person.png` });
    });
    test('Full view: team, calendar popup and bill with long names', async ({ page }) => {
      await open(page, { ...LONG, easy: false });
      await page.locator('.item').first().waitFor(); await check(page, '46-full-team-long');
      await page.goto('/s/glow/calendar'); await page.locator('.appt').first().click(); await page.locator('.sheet').waitFor(); await page.waitForTimeout(400); await check(page, '47-full-popup');
      await page.goto(`/s/glow/sales/${id(70)}`); await page.locator('.receipt').waitFor(); await check(page, '48-full-bill');
    });
  });
});
