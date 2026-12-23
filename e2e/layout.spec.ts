// Nothing may be cut off, wider than the screen, or hidden behind the bottom menu on any staff-login screen:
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
  // every button and warning can be brought fully clear of the bottom menu
  for (const e of shown.filter((x) => x.matches('button, a.btn, .notice') && !x.closest('.tabbar, .sidebar, .ez-foot'))) {
    e.scrollIntoView({ block: 'center' });
    const r = e.getBoundingClientRect();
    for (const y of [r.top + 3, r.bottom - 3]) if (document.elementFromPoint(r.left + r.width / 2, y)?.closest('.tabbar, .ez-foot')) { out.push(`behind the bottom menu: ${name(e)}`); break; }
  }
  window.scrollTo(0, 0); top.scrollTo?.(0, 0);
  return [...new Set(out)];
}, width);

test.describe('staff login screens', () => {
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
    const check = async (page: Page, screen: string) => {
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(size.name === 'phone' ? 500 : 250);
      const h1 = (await page.locator('.main h1').count()) ? await page.locator('.main h1').first().boundingBox() : null, bar = page.locator('.topbar');
      if (h1 && (await bar.isVisible()) && !(await page.locator('.sheet').count())) {
        const b = (await bar.boundingBox())!;
        expect.soft(h1.y, `${screen}: heading is behind the top bar`).toBeGreaterThanOrEqual(b.y + b.height - 1);
      }
      // boxes side by side are the same height
      expect.soft(await page.locator('.grid-2').evaluateAll((rows) => rows.filter((g) => {
        const boxes = [...g.querySelectorAll('.input')].map((i) => i.getBoundingClientRect());
        return new Set(boxes.map((x) => Math.round(x.height))).size > 1;
      }).map((g) => (g.textContent ?? '').slice(0, 40))), `${screen}: boxes of different height`).toEqual([]);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${size.name}-${lang}-${text}-${screen}.png` });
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
    });
  });
});
