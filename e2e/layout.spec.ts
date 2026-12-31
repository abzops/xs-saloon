// Nothing may be cut off, wider than the screen, overlapping, or hidden behind the bottom menu, with long names too:
// phone, tablet and laptop, English and Malayalam, normal and large text.
import { expect, test, type Page } from '@playwright/test';
import { ML } from '../src/lib/ml';
import { id, person, stub } from './api';

const SIZES = [{ name: 'phone', width: 360, height: 740 }, { name: 'tablet', width: 820, height: 1180 }, { name: 'laptop', width: 1366, height: 800 }];
const LARGE = Number(process.env.LARGE ?? 21); // LARGE=24 is 150% text
const SHOTS = process.env.SHOTS; // folder for screenshots
const meera = { ...person(5, 'Meera Das', '#9B5DE5'), user_id: id(95), username: 'meera.glow', phone: '+910000000002' };
const byEmail = { ...person(6, 'Old Email', '#9B5DE5'), user_id: id(96), email: 'old@example.com' };

/** Every string in the sample data: names and notes that somebody typed stay as they were typed. */
const typed = (x: unknown): string[] => (typeof x === 'string' ? [x] : x && typeof x === 'object' ? Object.values(x).flatMap(typed) : []);
// Names of products, brands and taxes, and the words of a login, are the same in both languages.
const SAME = /XS Salon by Xelorsoft|XS Salon|Xelorsoft|Razorpay|Starter|Growth|\bPro\b|UPI ID|UPI|GPay|PhonePe|[CS]?GST(IN)?|CSV|\bVIP\b|Username|Password|English|name@bank|\b[ap]m\b|https?:\/\/\S+|\S+@\S+|\+91|32ABCDE1234F1Z5|GS-YYMM-0042|98xxxxxxxx|pay_\w+|GS-[\d-]+/gi;
const DATA = ['Glow Studio', 'Main Street', 'Lakshmi Nair', 'Lakshmi', 'Anu', 'Rinu', 'Sajith', 'Meera Das', 'Old Email', 'Bindu Raj', 'Suresh Kumar', 'meera.glow', 'Haircut', 'Hair spa', 'Global colour', 'Hair', 'Argan oil shampoo', 'k7Qm-x3Fp', 'ABC123', 'Nair, Anu', '98xxxxxxxx'];

/** Words in the other language: everything a person sees or a screen reader says, but not what is typed in a box. */
const otherLanguage = async (page: Page, lang: 'en' | 'ml', data: string[]) => {
  const said = await page.evaluate(() => {
    const top = [...document.querySelectorAll('.sheet')].at(-1) ?? document.body, out: string[] = [];
    const walk = document.createTreeWalker(top, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const e = n.parentElement!;
      if (n.textContent?.trim() && !e.closest('script, style, textarea, .ez-lang, .lp, .avatar, .mark, [data-other-language]') && (e.closest('select')?.checkVisibility() || e.checkVisibility())) out.push(n.textContent.trim());
    }
    for (const e of top.querySelectorAll('[aria-label], [placeholder], [title]')) if (e.checkVisibility() && !e.closest('.ez-lang, .lp')) for (const a of ['aria-label', 'placeholder', 'title']) if (e.getAttribute(a)) out.push(e.getAttribute(a)!);
    return out;
  });
  if (lang === 'en') { const mine = data.filter((d) => /[ഀ-ൿ]/.test(d)).flatMap((d) => [d, ...d.split(' ')]).sort((a, b) => b.length - a.length); return [...new Set(said.map((t) => mine.reduce((x, d) => x.replaceAll(d, ''), t)).filter((t) => /[ഀ-ൿ]/.test(t) && t !== 'മലയാളം'))]; }
  const mine = [...data, ...DATA].filter((d) => /[A-Z@.]/.test(d) && !(d in ML)).flatMap((d) => [d, d.split(' ')[0], ...(/^[a-z]+\.[a-z0-9]+$/.test(d) ? d.split('.') : [])]).filter((d) => d.length > 2).sort((a, b) => b.length - a.length);
  return [...new Set(said.filter((t) => /[A-Za-z]{2}/.test(mine.reduce((x, d) => x.replaceAll(d, ''), t).replace(SAME, ''))))];
};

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
    if ((r.right > width + 1 || r.left < -1) && !e.closest('.cal, .table-wrap, .lp-win')) out.push(`off screen (${Math.round(r.left)} to ${Math.round(r.right)} of ${width}): ${name(e)}`);
    const css = getComputedStyle(e);
    if (css.overflowX !== 'visible' && css.overflowX !== 'auto' && e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0 && !(e instanceof HTMLInputElement && !e.readOnly) && !e.closest('.appt, .lp-win')) out.push(`text cut: ${name(e)} ${(e as HTMLInputElement).value ?? ''}`);
    // text that sticks out of its own button
    if (e.matches('button:not(.appt), a.btn')) {
      const range = document.createRange(); range.selectNodeContents(e);
      for (const t of range.getClientRects()) if (t.width > 1 && (t.right > r.right + 1 || t.left < r.left - 1 || t.bottom > r.bottom + 2 || t.top < r.top - 2)) { out.push(`text outside its button: ${name(e)}`); break; }
    }
  }
  // no text is clipped by a box around it, and no text or box lies under another box
  const all: { of: Element; r: DOMRect }[] = [];
  const every = document.createTreeWalker(top, NodeFilter.SHOW_TEXT);
  for (let n = every.nextNode(); n; n = every.nextNode()) {
    const e = n.parentElement!;
    if (!n.textContent?.trim() || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || e.closest('.sr-only, svg, option, select, textarea, script, style, .toasts, .lp-win, [aria-hidden="true"].collapse')) continue;
    const range = document.createRange(); range.selectNodeContents(n);
    for (const r of range.getClientRects()) if (r.width > 1) all.push({ of: e, r });
  }
  for (const { of, r } of all) for (let p: Element | null = of; p && p !== document.body; p = p.parentElement) {
    const css = getComputedStyle(p), b = p.getBoundingClientRect();
    const x = ['hidden', 'clip'].includes(css.overflowX) && (r.right > b.right + 1 || r.left < b.left - 1), y = ['hidden', 'clip'].includes(css.overflowY) && (r.bottom > b.bottom + 3 || r.top < b.top - 3);
    if ((x || y) && !(r.left >= b.right - 1 || r.right <= b.left || r.top >= b.bottom - 1)) { /* a line left out whole is not cut */ out.push(`text clipped: "${of.textContent?.trim().slice(0, 40)}" by ${name(p).slice(0, 60)}`); break; }
  }
  const boxes = shown.filter((e) => e.matches('.input, button, a.btn, .badge, .avatar, .chip') && !e.closest('.cal, .tabbar, .sidebar, .topbar, .ez-foot, .bk-bar, .dropdown, .lp-win, .lp'));
  const lies = (a: DOMRect, b: DOMRect) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4;
  boxes.forEach((e, i) => {
    const r = e.getBoundingClientRect();
    for (const o of boxes.slice(i + 1)) if (!e.contains(o) && !o.contains(e) && lies(r, o.getBoundingClientRect())) out.push(`boxes overlap: ${name(e)} and ${name(o)}`);
    for (const t of all) if (!e.contains(t.of) && !t.of.contains(e) && !t.of.closest('.cal, .tabbar, .sidebar, .topbar, .ez-foot, .bk-bar, .dropdown, .svc-pick') && !e.closest('.svc-pick') && lies(r, t.r)) out.push(`text under a box: "${t.of.textContent?.trim().slice(0, 30)}" and ${name(e)}`);
  });
  // a number in a box, and a dropdown's choice, are readable to the end
  const ruler = document.createElement('canvas').getContext('2d')!;
  for (const e of top.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input:is([inputmode="decimal"], [type="number"], [readonly]), select')) {
    const css = getComputedStyle(e), text = e instanceof HTMLSelectElement ? e.selectedOptions[0]?.textContent ?? '' : e.value;
    if (!e.checkVisibility({ opacityProperty: true })) continue;
    ruler.font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
    if (ruler.measureText(text).width > e.offsetWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight) + 1) out.push(`value cut: "${text}" ${Math.round(ruler.measureText(text).width)} in ${e.offsetWidth} px, ${e.className}`);
  }
  // a box you type in is never under 16px on a phone: an iPhone would zoom the page
  if (width < 720) for (const e of shown) if (e.matches('input:not([type="checkbox"], [type="radio"], [type="color"]), textarea') && parseFloat(getComputedStyle(e).fontSize) < 16) out.push(`letters under 16px: ${name(e)}`);
  // a word is never split over two lines (a username may turn after its dot)
  const words = document.createTreeWalker(top, NodeFilter.SHOW_TEXT);
  for (let n = words.nextNode(); n; n = words.nextNode()) {
    const e = n.parentElement!;
    if (!e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || e.closest('.sr-only, svg, option, textarea, script, style, .link-box')) continue;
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
    const css = getComputedStyle(e); pen.font = `${css.fontWeight} ${getComputedStyle(e, '::placeholder').fontSize} ${css.fontFamily}`;
    if (pen.measureText(e.placeholder).width > e.offsetWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight) - (e.type === 'search' ? parseFloat(css.fontSize) : 0) + 1) out.push(`hint cut: "${e.placeholder}"`);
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
    let data: string[] = [];
    const open = async (page: Page, over: Record<string, unknown> = {}, path = '/s/glow/team') => {
      data = typed(over);
      await page.addInitScript((l) => localStorage.setItem('xs-lang', l), lang);
      // what the phone's own "larger text" setting does: 16 → 21 px
      if (text === 'large') await (await page.context().newCDPSession(page)).send('Page.setFontSizes', { fontSizes: { standard: LARGE, fixed: 17 } });
      await stub(page, 'owner', { easy: true, team: [meera, byEmail], ...over });
      await page.goto(path);
    };
    const check = async (page: Page, screen: string, scrolled = false) => { // scrolled: the person has moved down this page themselves
      await page.evaluate((top) => { if (top) window.scrollTo(0, 0); return document.fonts.ready; }, !scrolled);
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
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${size.name}-${lang}-${text}-${screen}.png`, fullPage: !!process.env.FULL });
      if (SHOTS) { // and the rest of a long page or popup
        const more = await page.evaluate(() => { const s = [...document.querySelectorAll('.sheet')].at(-1), at = window.scrollY; if (s) { if (s.scrollHeight <= s.clientHeight + 40) return null; s.scrollTo(0, 99999); } else { if (document.documentElement.scrollHeight <= window.innerHeight + 60) return null; window.scrollTo(0, 99999); } return at; });
        if (more !== null) { await page.waitForTimeout(150); await page.screenshot({ path: `${SHOTS}/${size.name}-${lang}-${text}-${screen}-end.png` }); await page.evaluate((y) => { window.scrollTo(0, y); [...document.querySelectorAll('.sheet')].at(-1)?.scrollTo(0, 0); }, more); }
      }
      if (!screen.includes('landing')) expect.soft(await otherLanguage(page, lang, data), `${screen}: words left in the other language`).toEqual([]);
      expect.soft(await problems(page, size.width), screen).toEqual([]);
    };
    const say = (words: keyof typeof ML) => (lang === 'ml' ? ML[words] : words);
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
      await page.getByRole('button', { name: say('Add team member') }).click();
      await page.getByRole('dialog').getByLabel(say('Name'), { exact: true }).fill('Meera Das'); await page.waitForTimeout(400); await check(page, '13-full-add');
      await page.getByRole('button', { name: say('Save and make login') }).click(); await page.getByTestId('staff-password').waitFor(); await page.waitForTimeout(400); await check(page, '14-full-login-ready');
      await page.goto('/s/glow/team?p=' + id(5)); await page.getByRole('dialog').waitFor(); await page.waitForTimeout(400); await check(page, '15-full-person');
    });
    test('sign-in page', async ({ page }) => {
      await page.addInitScript((l) => localStorage.setItem('xs-lang', l), lang);
      if (text === 'large') await (await page.context().newCDPSession(page)).send('Page.setFontSizes', { fontSizes: { standard: LARGE, fixed: 17 } });
      await stub(page); await page.goto('/login?u=meera.glow'); await page.locator('form').waitFor(); await check(page, '16-sign-in');
    });
    test('login turned off', async ({ page }) => {
      await page.addInitScript((l) => localStorage.setItem('xs-lang', l), lang);
      if (text === 'large') await (await page.context().newCDPSession(page)).send('Page.setFontSizes', { fontSizes: { standard: LARGE, fixed: 17 } });
      await stub(page, 'stylist', { easy: true, my_salons: [], salons: [] }, {}, { xs_staff_login: true });
      await page.goto('/s/glow/team'); await page.locator('.ios-titles h1').waitFor(); await expect.soft(page.getByText(say('Your login is turned off'))).toBeVisible(); await check(page, '17-turned-off');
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
    // ───── QA's retest of 24 Dec, 13:50: must-fix 1–4 and small points 2–5 ─────
    const NAMES_LONG = lang === 'ml' ? { client: 'ഏലിയാമ്മ കുരുവിള ഉണ്ണികൃഷ്ണൻ', staff: 'ശ്രീലക്ഷ്മി ഉണ്ണികൃഷ്ണൻ' } : { client: 'Aleyamma Kuruvilla Unnikrishnan', staff: 'Sreelakshmi Unnikrishnan' };
    const RETEST = { ...LONG, client: { ...LONG.client, full_name: NAMES_LONG.client }, team: [{ ...LONG.team[0], display_name: NAMES_LONG.staff }, LONG.team[1]] };
    const CLASH = new Error(`${NAMES_LONG.staff} already has an appointment at that time`);
    const soon = (d: number, h: number) => new Date(Date.parse(`${new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())}T00:00:00+05:30`) + d * 864e5 + h * 36e5).toISOString();
    const OFF = [{ id: id(81), salon_id: id(1), staff_id: id(5), start_at: soon(5, 0), end_at: soon(6, 0), reason: null }, { id: id(82), salon_id: id(1), staff_id: id(2), start_at: soon(6, 9.5), end_at: soon(6, 13.5), reason: 'Family function at home' },
      { id: id(83), salon_id: id(1), staff_id: null, start_at: soon(8, 0), end_at: soon(11, 0), reason: null }];
    for (const easy of [true, false]) test(`${easy ? 'Easy' : 'Full'} view: a taken time shows the reason and "Book anyway" (retest 1)`, async ({ page }) => {
      await open(page, { ...RETEST, easy, book_appointment: CLASH }, '/s/glow/calendar');
      await page.locator(easy ? '.ez-appt > .ez-row' : '.appt').first().click(); await page.locator('.sheet .btn:has(.lucide-pencil)').click(); await page.locator('.sheet form').waitFor(); await page.waitForTimeout(500);
      await page.locator('.sheet form .btn.primary.xl').click();
      await seen(page, '.sheet .notice', 'the whole message is seen (1)'); await seen(page, '.sheet form .btn.danger', '"Book anyway" is seen (1)'); await check(page, `50-clash-${easy ? 'easy' : 'full'}`);
      if (SHOTS) { await page.locator('.sheet form .btn.danger').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${SHOTS}/${size.name}-${lang}-${text}-50-clash-${easy ? 'easy' : 'full'}-seen.png` }); }
    });
    test('leave list with dates (retest 2)', async ({ page }) => {
      await open(page, { ...RETEST, time_off: OFF }, '/s/glow/calendar');
      await page.locator('.ez > .btn.ghost').click(); await page.locator('.sheet .list .item').nth(2).waitFor(); await page.waitForTimeout(400); await check(page, '51-leave-list');
      // one tap asks first; No keeps the leave, Remove removes it (UI/UX, 25 Dec)
      let removed = 0; page.on('request', (r) => { if (r.url().includes('/rpc/remove_time_off')) removed++; });
      const row = page.locator('.sheet .list .item').first();
      await row.locator('.btn.ghost').click(); await row.locator('.ask-row').waitFor(); await check(page, '51b-leave-ask');
      await row.locator('.ask-row .btn:not(.danger)').click(); await row.locator('.btn.ghost').waitFor(); expect(removed).toBe(0);
      await row.locator('.btn.ghost').click(); await row.locator('.ask-row .btn.danger').click(); await expect.poll(() => removed).toBe(1);
    });
    test('Full view: New bill with long names (retest 3, small 3)', async ({ page }) => {
      await open(page, { ...RETEST, easy: false }, '/s/glow/sales/new');
      await page.locator('.menu-tile').nth(1).click(); await page.locator('.menu-tile').first().click();
      for (const s of await page.getByLabel(say('Done by')).all()) await s.selectOption(id(5));
      await page.locator('.segmented button').nth(1).click(); await page.locator('.menu-tile').first().click(); await page.getByLabel(say('Search clients')).fill('Al'); await page.locator('.dropdown .item').first().click();
      await check(page, '52-full-new-bill', true);
    });
    test('Full view: calendar and Home with long names (retest 4, small 4)', async ({ page }) => {
      await open(page, { ...RETEST, easy: false }, '/s/glow/calendar');
      await page.locator('.appt').first().waitFor(); await page.waitForTimeout(300); await page.locator('.cal').evaluate((e) => { e.scrollTop = 40; }); await check(page, '53-full-calendar');
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth), 'the page is not wider than the screen').toBeLessThanOrEqual(size.width);
      await page.getByLabel(say('Team member')).selectOption(id(5)); await check(page, '54-full-calendar-one');
      await page.goto('/s/glow'); await page.locator('.dash').waitFor(); await check(page, '55-full-home');
    });
    test('a message never covers the popup title (small 2)', async ({ page }) => {
      await open(page, RETEST, '/s/glow/calendar');
      await page.locator('.ez-appt > .ez-row').nth(2).click(); await page.locator('.sheet').waitFor(); await page.waitForTimeout(500);
      await page.locator('.sheet .row .btn').first().click(); await page.locator('.toast').waitFor(); await page.waitForTimeout(450);
      await page.locator('.sheet').evaluate((e) => { e.scrollTop = 0; });
      const [toast, title] = [await page.locator('.toast').boundingBox(), await page.locator('.sheet-head').boundingBox()];
      expect.soft(toast!.y + toast!.height, 'the message ends above the title').toBeLessThanOrEqual(title!.y + 1);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${size.name}-${lang}-${text}-56-message.png` });
    });
    test('a bill printed from dark mode has dark lines (small 5)', async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem('xs-theme', 'dark'));
      await open(page, RETEST, `/s/glow/sales/${id(70)}`);
      await page.locator('.receipt').waitFor(); await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; }); await page.emulateMedia({ media: 'print' });
      const light = await page.locator('.receipt').evaluate((r) => [...r.querySelectorAll('*')].filter((e) => e.childNodes.length && getComputedStyle(e).color.match(/\d+/g)!.slice(0, 3).some((c) => +c > 180)).map((e) => e.textContent!.slice(0, 30)));
      expect.soft(light, 'pale text on paper').toEqual([]);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${size.name}-${lang}-${text}-57-print.png`, fullPage: true });
    });
    test('very long words: today\'s sale, client title, username (retest 19:20)', async ({ page }) => {
      const who = lang === 'ml' ? 'തെക്കേപ്പറമ്പിൽ ഗോപാലകൃഷ്ണൻ' : 'Thekkeparambil Gopalakrishnan';
      const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
      await open(page, { ...RETEST, client: { ...RETEST.client, full_name: who }, team: [{ ...LONG.team[0], display_name: who, username: 'gopalakrishnan.sreelakshmi11' }, LONG.team[1]],
        dashboard_summary: { today: day, appts_today: 13, clients_total: 1260, revenue_today: 2081655, bills_today: 23 } }, '/s/glow');
      const wide = async (at: string) => expect.soft(await page.evaluate(() => document.documentElement.scrollWidth), `${at} is not wider than the screen`).toBeLessThanOrEqual(size.width);
      await page.locator('.ez-sales').waitFor(); await check(page, '57a-home'); await wide('Home');
      if (SHOTS) { await page.locator('.ez-sales').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${SHOTS}/${size.name}-${lang}-${text}-57a-sale.png` }); }
      await page.goto(`/s/glow/clients/${id(30)}`); await page.locator('.detail-head').waitFor(); await check(page, '57b-client'); await wide('Client page');
      await page.goto('/s/glow/team?full=1'); await page.locator('.item').first().waitFor(); await check(page, '57c-team'); await wide('Team');
      await page.locator('.item', { hasText: 'gopala' }).click(); await page.locator('.sheet').waitFor(); await page.waitForTimeout(450); await check(page, '57d-person');
      // a word longer than any screen still breaks
      await page.goto(`/s/glow/clients/${id(30)}`); await page.locator('.detail-head h1').evaluate((e) => { e.textContent = 'Venkatanarasimharajuvaripeta'.repeat(3); }); await wide('Client page with one endless word');
    });
    // ───── Every other page, with long names, in Easy and Full view ─────
    const long = lang === 'ml'
      ? { salon: 'ഗ്ലോ ബ്യൂട്ടി സ്റ്റുഡിയോ ആൻഡ് ബ്രൈഡൽ ലോഞ്ച്', service: 'ബ്രൈഡൽ മേക്കപ്പ് വിത്ത് ഹെയർസ്റ്റൈലിങ്', product: 'ആർഗൻ ഓയിൽ ഷാംപൂ സൾഫേറ്റ് ഫ്രീ', cat: 'ബ്രൈഡൽ മേക്കപ്പ്' }
      : { salon: 'Glow Beauty Studio and Bridal Lounge', service: 'Bridal makeup with hairstyling', product: 'Moroccan argan oil shampoo, sulphate free 250 ml', cat: 'Bridal and party makeup' };
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
    const svc = [[long.service, 180, 1800000, 'women', false], ['Haircut', 45, 60000, 'unisex', true], ['Global hair colour with ammonia-free products', 150, 1250000, 'women', true]].map(([name, d, p, g, on], i) => ({ id: id(20 + i), salon_id: id(1), category_id: i ? id(10) : id(11), name, description: 'With trial, draping and touch-up kit', duration_min: d, price_paise: p, gender: g, online_bookable: on, sort: i, status: 'active' }));
    const PAGES = { ...RETEST, salon: { name: long.salon, address: 'First floor, Metro Pillar 642, Edappally', city: 'Kochi, Ernakulam', booking_note: 'Please arrive five minutes early' }, services: svc,
      client: { ...RETEST.client, tags: ['VIP', 'Bridal'], visit_count: 14, total_spent_paise: 18640000, date_of_birth: '1990-12-26', anniversary: '2015-05-14', email: 'aleyamma.unnikrishnan@example.com', notes: 'Sensitive scalp, ammonia-free colour only' },
      service_categories: [{ id: id(10), salon_id: id(1), name: 'Hair', sort: 1 }, { id: id(11), salon_id: id(1), name: long.cat, sort: 2 }],
      products: [[long.product, 'retail', 6, 118000], ['Developer 20 volume', 'consumable', 1, 0]].map(([name, kind, q, p], i) => ({ id: id(40 + i), salon_id: id(1), name, brand: 'Professional Hair Care India', sku: null, kind, price_paise: p, cost_paise: 60000, stock_qty: q, reorder_level: 2, unit: 'bottle', status: 'active', gst_rate_bp: 1800 })),
      stock_moves: [{ id: id(90), qty: 12, reason: 'purchase', note: 'Kerala Beauty Supplies, bill 4471', created_at: soon(-3, 11) }, { id: id(91), qty: -2, reason: 'use', note: null, created_at: soon(-1, 15) }],
      expenses: [{ id: id(92), category: 'Products & supplies', amount_paise: 2245000, expense_date: today, method: 'bank', description: 'Kerala Beauty Supplies, monthly order' }],
      invoice: { status: 'partial', total_paise: 1978000, paid_paise: 1000000 },
      saas_payments: [{ id: id(93), plan: 'growth', period: 'year', amount_paise: 999000, paid_at: soon(-1, 12), covers_to: soon(365, 0), payment_id: 'pay_QxYz1234567890', status: 'paid' }],
      dashboard_summary: { today, appts_today: 13, appts_by_status: { booked: 2, confirmed: 11 }, online_today: 2, new_clients_month: 25, clients_total: 1260, low_stock: 1, birthdays_week: [{ id: id(30), name: NAMES_LONG.client, phone: '+910000000001', date: '1990-12-26' }],
        revenue_today: 12845000, collected_today: 12845000, bills_today: 23, methods_today: { upi: 11135000, cash: 1210000, card: 500000 }, dues_paise: 1212050, revenue_month: 132000000, expenses_month: 49000000, last7: [] },
      sales_report: { totals: { bills: 212, gross: 1, discount: 125000, tax: 2300000, net: 132230050, tips: 0, avg_bill: 1115050, due: 0 }, service_revenue: 110500000, product_revenue: 21800000, expenses: 49000000,
        by_day: Array.from({ length: 24 }, (_, i) => ({ d: `${today.slice(0, 8)}${String(i + 1).padStart(2, '0')}`, v: 2230000 + i * 310000, n: 2 + i })), by_method: [{ method: 'upi', amount: 92300000 }, { method: 'cash', amount: 30000000 }, { method: 'card', amount: 9930050 }],
        by_staff: [{ id: id(5), name: NAMES_LONG.staff, color: '#9B5DE5', revenue: 72300000, services: 1, products: 1, commission: 7230000, bills: 112 }, { id: id(2), name: 'Suresh Kumar', color: '#EB6834', revenue: 59930050, services: 1, products: 1, commission: 5993000, bills: 100 }],
        top_services: [{ name: long.service, qty: 42, revenue: 75600000 }, { name: 'Haircut', qty: 160, revenue: 9600000 }], top_products: [{ name: long.product, qty: 12, revenue: 1416000 }], new_clients: 25, appointments: { completed: 188, no_show: 4 } },
      public_salon: { name: long.salon, slug: 'glow', phone: '+910000000000', address: 'First floor, Metro Pillar 642, Edappally', city: 'Kochi, Ernakulam', timezone: 'Asia/Kolkata', open_time: '09:00:00', close_time: '21:00:00', note: 'Please arrive five minutes early', demo: true, today,
        categories: [{ id: id(10), name: 'Hair' }, { id: id(11), name: long.cat }], services: svc, staff: [{ id: id(5), name: NAMES_LONG.staff, title: null, color: '#9B5DE5' }, { id: id(2), name: 'Suresh Kumar', title: null, color: '#EB6834' }] },
      public_book: { ref: 'ABC123', token: id(77), salon: long.salon, phone: '+910000000000', start: `${today}T10:30`, staff: NAMES_LONG.staff, total_paise: 1800000 },
      public_booking: { ref: 'ABC123', salon: long.salon, slug: 'glow', phone: '+910000000000', address: 'First floor, Metro Pillar 642, Edappally', city: 'Kochi, Ernakulam', status: 'booked', start: `${today}T10:30`, staff: NAMES_LONG.staff, services: [long.service, 'Haircut'], total_paise: 1860000, can_cancel: true },
    };
    for (const easy of [true, false]) test.describe(easy ? 'Easy' : 'Full', () => {
      test.describe.configure({ timeout: 120_000 });
      const n = (s: string) => `${s}-${easy ? 'easy' : 'full'}`;
      const popup = async (page: Page, name: string, shot: string) => { await page.locator('.sheet').last().waitFor(); await page.waitForTimeout(450); await check(page, n(shot)); await page.locator('.sheet [data-close]').last().click(); await expect(page.locator('.sheet')).toHaveCount(0); void name; };
      const go = (page: Page, path: string) => page.goto(`/s/glow/${path}`);
      test('every page: Clients and Sales', async ({ page }) => {
        await open(page, { ...PAGES, easy }, '/s/glow/clients');
        await page.locator('.list .item').first().waitFor(); await check(page, n('60-clients'));
        await page.getByRole('button', { name: say('Add client') }).click(); await page.locator('.sheet').waitFor(); await page.getByText(say('More details')).click(); await popup(page, 'new client', '61-client-new');
        await go(page, `clients/${id(30)}`); await page.locator('.detail-head').waitFor(); await page.locator('.list .item').first().waitFor(); await check(page, n('62-client'));
        await page.locator('.segmented button').nth(1).click(); await page.waitForTimeout(400); await check(page, n('63-client-bills'));
        await page.getByRole('button', { name: say('Edit') }).click(); await popup(page, 'edit client', '64-client-edit');
        await page.getByRole('button', { name: /^(WhatsApp|വാട്സ്ആപ്പ്)/ }).click(); await popup(page, 'message', '65-whatsapp');
        await go(page, 'sales'); await page.locator('.list .item').first().waitFor(); await check(page, n('66-sales'));
        await page.locator('.segmented button').nth(1).click(); await page.waitForTimeout(500); await check(page, n('67-sales-dues'));
      });
      test('every page: Services and Inventory', async ({ page }) => {
        await open(page, { ...PAGES, easy }, '/s/glow/services');
        await page.locator('.list .item').first().waitFor(); await check(page, n('68-services'));
        await page.locator('.list .item').first().click(); await popup(page, 'service', '69-service');
        await page.getByRole('button', { name: say('Rename') }).first().click(); await popup(page, 'category', '70-category');
        await go(page, 'inventory'); await page.locator('.list .item').first().waitFor(); await check(page, n('71-inventory'));
        await page.getByRole('button', { name: say('Add product') }).click(); await popup(page, 'product', '72-product');
        await page.locator('.list .item').first().click(); await page.locator('.sheet .list').waitFor(); await popup(page, 'stock', '73-stock');
      });
      test('every page: Reports', async ({ page }) => {
        await open(page, { ...PAGES, easy }, '/s/glow/reports');
        await page.locator('.viz svg').first().waitFor(); await check(page, n('74-reports'));
        const table = page.getByRole('button', { name: say('Table'), exact: true }); while (await table.count()) await table.first().click();
        await check(page, n('75-reports-tables'));
        await page.getByRole('button', { name: say('Add expense') }).click(); await popup(page, 'expense', '76-expense');
        await page.getByRole('button', { name: say('Remove expense') }).click(); await popup(page, 'remove', '77-expense-remove');
      });
      test('every page: Settings, Plan and Home', async ({ page }) => {
        await open(page, { ...PAGES, easy }, '/s/glow/settings');
        await page.getByText(say('Your salons')).waitFor(); await check(page, n('78-settings'));
        await page.getByRole('button', { name: say('Load sample data') }).click(); await popup(page, 'sample', '79-sample-data');
        await go(page, 'plan'); await page.locator('.plan-card').first().waitFor(); await check(page, n('80-plan'));
        await page.getByRole('button', { name: say('Yearly') }).click(); await page.waitForTimeout(400); await check(page, n('81-plan-year'));
        await page.goto('/s/glow'); await page.locator(easy ? '.ez-tiles' : '.dash').waitFor(); await check(page, n('82-home'));
      });
      test('every page: bill, bookings and the full New bill', async ({ page }) => {
        const two = [{}, { staff_id: id(2), start_at: soon(0, 10.25), end_at: soon(0, 11) }, { start_at: soon(0, 16), end_at: soon(0, 16.25) }];
        await open(page, { ...PAGES, easy, appts: two }, `/s/glow/sales/${id(70)}`);
        await page.locator('.receipt').waitFor(); await check(page, n('83-bill'));
        await go(page, 'calendar'); await page.locator(easy ? '.ez-appt' : '.appt').first().waitFor(); await page.waitForTimeout(300); if (!easy) await page.locator('.cal').evaluate((e) => { e.scrollTop = 40; }); await check(page, n('84-calendar'));
        if (!easy) expect.soft(await page.locator('.appt').evaluateAll((all) => { const r = all.map((e) => e.getBoundingClientRect()); return r.some((a, i) => r.some((b, j) => j > i && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1)); }), 'bookings at the same time stand side by side').toBe(false);
        await page.locator(easy ? '.ez-appt > .ez-row' : '.appt').first().click(); await popup(page, 'booking', '85-booking');
        if (!easy) { await page.getByRole('button', { name: say('New appointment') }).click(); await popup(page, 'new booking', '86-new-booking'); }
        await go(page, 'sales/new?full=1'); await page.locator('.menu-tile').first().click(); await page.locator('.segmented button').nth(2).click(); await page.waitForTimeout(400); await check(page, n('87-new-bill'), true);
        await page.getByRole('button', { name: say('Split payment') }).click(); await page.getByRole('button', { name: /Show UPI|UPI കോഡ്/ }).click(); await check(page, n('88-new-bill-split'), true);
        await go(page, 'team?full=1'); await page.locator('.item').first().waitFor(); await check(page, n('89-team'));
      });
    });
    test('every page: sign-in, sign-up, reset, new salon', async ({ page }) => {
      await open(page, PAGES, '/setup'); await page.locator('form').waitFor(); await check(page, '90-setup');
      await page.evaluate(() => localStorage.clear());
      const out = await page.context().newPage(); await out.setViewportSize({ width: size.width, height: size.height });
      if (text === 'large') await (await page.context().newCDPSession(out)).send('Page.setFontSizes', { fontSizes: { standard: LARGE, fixed: 17 } });
      await out.addInitScript((l) => localStorage.setItem('xs-lang', l), lang);
      await stub(out); await out.goto('/login'); await out.locator('form').waitFor(); await check(out, '91-sign-in');
      await out.getByRole('button', { name: say('Create account') }).first().click(); await out.waitForTimeout(500); await check(out, '92-sign-up');
      await out.getByRole('button', { name: say('Sign in') }).first().click(); await out.getByText(say('Forgot password?')).click(); await out.waitForTimeout(500); await check(out, '93-reset');
      await out.goto('/'); await out.locator('h1').waitFor(); await check(out, '94-landing');
    });
    test('every page: online booking', async ({ page }) => {
      await open(page, PAGES, '/book/glow');
      await page.locator('.svc-card').first().waitFor(); await check(page, '95-book');
      await page.locator('.svc-card').first().click(); await page.locator('.svc-card').nth(1).click(); await page.locator('.slot').first().click(); await page.getByLabel(say('Name')).fill(NAMES_LONG.client); await page.getByLabel(say('Mobile number')).fill('9847000001'); await check(page, '96-book-details', true);
      await page.getByRole('button', { name: say('Confirm booking') }).click(); await page.getByText(say('You\'re booked')).waitFor(); await check(page, '97-booked');
      await page.goto(`/booking/${id(77)}`); await page.locator('.bk-facts').waitFor(); await page.getByRole('button', { name: say('Cancel booking') }).click(); await check(page, '98-my-booking');
    });
    test('Full view: team, calendar popup and bill with long names', async ({ page }) => {
      await open(page, { ...LONG, easy: false });
      await page.locator('.item').first().waitFor(); await check(page, '46-full-team-long');
      await page.goto('/s/glow/calendar'); await page.locator('.appt').first().click(); await page.locator('.sheet').waitFor(); await page.waitForTimeout(400); await check(page, '47-full-popup');
      await page.goto(`/s/glow/sales/${id(70)}`); await page.locator('.receipt').waitFor(); await check(page, '48-full-bill');
    });
  });
});
