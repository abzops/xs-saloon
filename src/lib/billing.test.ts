import { describe, expect, it } from 'vitest';
import { handle, type Env } from '../../supabase/functions/salon-billing/handler';
import { planAccess } from './plan';
import type { Subscription } from './types';

const env: Env = { SUPABASE_URL: 'https://db.test', SERVICE_KEY: 'svc', RAZORPAY_KEY_ID: 'rzp_live_x', RAZORPAY_KEY_SECRET: 's', RAZORPAY_WEBHOOK_SECRET: 'hook' };
const SALON = '00000000-0000-4000-8000-000000000001';
type Call = { url: string; body: Record<string, unknown> };
function server(routes: Record<string, [number, unknown]>) {
  const calls: Call[] = [];
  const http = (async (u: string, init?: RequestInit) => {
    calls.push({ url: u, body: init?.body ? JSON.parse(String(init.body)) : {} });
    const k = Object.keys(routes).find((r) => u.includes(r));
    const [status, body] = k ? routes[k] : [404, {}];
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { calls, http };
}
const app = (body: object) => new Request('https://f.test', { method: 'POST', headers: { authorization: 'Bearer t' }, body: JSON.stringify(body) });
const hook = async (body: object, secret = 'hook') => {
  const raw = JSON.stringify(body);
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = [...new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(raw)))].map((b) => b.toString(16).padStart(2, '0')).join('');
  return new Request('https://f.test', { method: 'POST', headers: { 'x-razorpay-signature': sig }, body: raw });
};
const paidEvent = { event: 'payment_link.paid', payload: { payment_link: { entity: { id: 'plink_1', amount_paid: 49900 } }, payment: { entity: { id: 'pay_1' } } } };
const USER = { '/auth/v1/user': [200, { id: 'u1', email: 'o@example.com' }] as [number, unknown] };

describe('salon-billing', () => {
  it('refuses a webhook with a wrong or missing signature', async () => {
    const { calls, http } = server({});
    expect((await handle(await hook(paidEvent, 'wrong'), env, http)).status).toBe(401);
    expect((await handle(new Request('https://f.test', { method: 'POST', headers: { 'x-razorpay-signature': '' }, body: '{}' }), env, http)).status).toBe(401);
    expect((await handle(await hook(paidEvent, 'x'), { ...env, RAZORPAY_WEBHOOK_SECRET: undefined }, http)).status).toBe(401);
    expect(calls).toHaveLength(0);
  });
  it('records a signed payment and ignores other events', async () => {
    const { calls, http } = server({ saas_paid: [200, 'paid'] });
    expect(await (await handle(await hook(paidEvent), env, http)).json()).toEqual({ result: 'paid' });
    expect(calls[0].body).toEqual({ p_link: 'plink_1', p_payment: 'pay_1', p_amount: 49900 });
    expect(await (await handle(await hook({ event: 'payment.failed' }), env, http)).json()).toEqual({ result: 'ignored' });
    expect(calls).toHaveLength(1);
  });
  it('asks Razorpay to retry when saving fails', async () => {
    expect((await handle(await hook(paidEvent), env, server({ saas_paid: [500, {}] }).http)).status).toBe(502);
  });
  it('needs a signed-in user', async () => {
    expect((await handle(app({ action: 'start', salon: SALON }), env, server({ '/auth/v1/user': [401, {}] }).http)).status).toBe(401);
  });
  it('creates a link with the price from the database', async () => {
    const { calls, http } = server({ ...USER, saas_start: [200, { id: 'p1', amount_paise: 49900, plan: 'starter', period: 'month', url: null, salon: 'Glow', slug: 'glow' }],
      'api.razorpay.com': [200, { id: 'plink_1', short_url: 'https://rzp.io/x' }], saas_attach: [200, null] });
    const r = await handle(app({ action: 'start', salon: SALON, plan: 'starter', period: 'month', amount: 1 }), env, http);
    expect(await r.json()).toEqual({ url: 'https://rzp.io/x' });
    expect(calls.find((c) => c.url.includes('razorpay'))!.body).toMatchObject({ amount: 49900, currency: 'INR', description: 'XS Salon Starter, one month, for Glow', notes: { product: 'xs-salon', app: 'xs-salon', salon_id: SALON }, callback_url: 'https://salon.xelorsoft.com/s/glow/plan?paid=1' });
    expect(calls.find((c) => c.url.includes('attach'))!.body).toMatchObject({ p_link: 'plink_1', p_test: false });
  });
  it('shows the database rule, hides everything else', async () => {
    const rule = await handle(app({ action: 'start', salon: SALON }), env, server({ ...USER, saas_start: [400, { code: 'P0001', message: 'Only the salon owner can pay for the plan' }] }).http);
    expect((await rule.json()).error).toBe('Only the salon owner can pay for the plan');
    const other = await handle(app({ action: 'start', salon: SALON }), env, server({ ...USER, saas_start: [500, { message: 'secret detail' }] }).http);
    expect(JSON.stringify(await other.json())).not.toContain('secret');
  });
  it('finds a payment the webhook missed', async () => {
    const { calls, http } = server({ ...USER, saas_open_links: [200, ['plink_1']], 'api.razorpay.com': [200, { id: 'plink_1', status: 'paid', amount_paid: 49900, payments: [{ payment_id: 'pay_1' }] }], saas_paid: [200, 'paid'] });
    expect(await (await handle(app({ action: 'check', salon: SALON }), env, http)).json()).toEqual({ paid: true });
    expect(calls.at(-1)!.body).toMatchObject({ p_payment: 'pay_1' });
  });
  it('says so when payments are not set up', async () => {
    expect((await handle(app({ action: 'start', salon: SALON }), { ...env, RAZORPAY_KEY_ID: undefined }, server(USER).http)).status).toBe(503);
  });
});

it('works out plan access like the database', () => {
  const now = Date.parse('2026-12-22T12:00:00Z'), at = (d: number) => new Date(now + d * 864e5).toISOString();
  const s = (trial: number, paid: number | null, complimentary = false, plan = 'starter') => planAccess({ salon_id: 'x', plan, status: 'trialing', trial_ends_at: at(trial), paid_until: paid === null ? null : at(paid), complimentary } as Subscription, now);
  expect(s(2, null)).toMatchObject({ state: 'trial', daysLeft: 2 });
  expect(s(-1, null)).toMatchObject({ state: 'ended', hadPlan: false });
  expect(s(-1, 10)).toMatchObject({ state: 'paid', daysLeft: 10 });
  expect(s(-40, -2)).toMatchObject({ state: 'grace', daysLeft: 1 });
  expect(s(-40, -4)).toMatchObject({ state: 'ended', hadPlan: true });
  expect(s(-40, null, true)).toMatchObject({ state: 'free', plan: 'pro' });
  expect([s(2, 32).plan, s(-1, 32).plan, s(-1, null).plan, s(-1, 32, false, 'growth').plan]).toEqual(['pro', 'starter', 'pro', 'growth']);
});
