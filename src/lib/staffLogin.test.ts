import { describe, expect, it } from 'vitest';
import { generatePassword, handle, type Env } from '../../supabase/functions/staff-login/handler';
import { credentialsText, isUsername, loginEmail, loginUrl } from './staffLogin';

const env: Env = { SUPABASE_URL: 'https://db.test', SERVICE_KEY: 'svc', ANON_KEY: 'anon' };
const SALON = '00000000-0000-4000-8000-000000000001', STAFF = '00000000-0000-4000-8000-000000000002';
type Call = { method: string; url: string; auth: string; body: Record<string, unknown> };
function server(routes: Record<string, [number, unknown]>) {
  const calls: Call[] = [];
  const http = (async (u: string, init: RequestInit) => {
    calls.push({ method: init.method!, url: u, auth: (init.headers as Record<string, string>).authorization, body: init.body ? JSON.parse(String(init.body)) : {} });
    const [status, body] = routes[Object.keys(routes).find((r) => `${init.method} ${u}`.includes(r)) ?? ''] ?? [404, {}];
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { calls, http };
}
const ask = (body: unknown, headers: Record<string, string> = { authorization: 'Bearer owner', apikey: 'anon' }) =>
  new Request('https://f.test', { method: 'POST', headers, body: JSON.stringify(body) });
const prepared = { username: 'anu.glow', email: 'anu.glow@staff.xelorsoft.com', name: 'Anu', phone: '+919847000001', role: 'stylist' };
const create = { action: 'create', salon: SALON, staff: STAFF };

describe('staff-login function', () => {
  it('checks as the owner first, then makes the account and links it', async () => {
    const { calls, http } = server({ prepare_staff_login: [200, prepared], 'POST https://db.test/auth/v1/admin/users': [200, { id: 'u9' }], attach_staff_login: [200, {}] });
    const res = await handle(ask(create), env, http);
    const out = await res.json();
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(out).toMatchObject({ username: 'anu.glow', phone: '+919847000001', role: 'stylist' });
    expect(calls.map((c) => c.auth)).toEqual(['Bearer owner', 'Bearer svc', 'Bearer owner']);
    expect(calls[1].body).toMatchObject({ email: prepared.email, password: out.password, email_confirm: true, app_metadata: { xs_staff_salon: SALON, xs_staff_row: STAFF } });
    expect(calls[2].body).toEqual({ p_salon: SALON, p_staff: STAFF, p_user: 'u9', p_username: 'anu.glow' });
  });
  it('makes no account when the owner check fails, and passes the reason on', async () => {
    const full = server({ prepare_staff_login: [400, { code: 'P0001', message: 'Your plan includes 2 staff logins' }] });
    const res = await handle(ask(create), env, full.http);
    expect([res.status, (await res.json()).error]).toEqual([400, 'Your plan includes 2 staff logins']);
    expect(full.calls).toHaveLength(1);
    expect((await handle(ask(create), env, server({ prepare_staff_login: [403, { code: '42501', message: 'x' }] }).http)).status).toBe(403);
  });
  it('removes the account again when it cannot be linked', async () => {
    const { calls, http } = server({ prepare_staff_login: [200, prepared], 'POST https://db.test/auth/v1/admin/users': [200, { id: 'u9' }], attach_staff_login: [400, { code: 'P0001', message: 'no' }], DELETE: [200, {}] });
    expect((await handle(ask(create), env, http)).status).toBe(400);
    expect(calls.at(-1)).toMatchObject({ method: 'DELETE', url: 'https://db.test/auth/v1/admin/users/u9' });
  });
  it('resets a password only on the account the database names', async () => {
    const { calls, http } = server({ prepare_staff_password_reset: [200, { ...prepared, user_id: 'u5' }], PUT: [200, {}] });
    const out = await (await handle(ask({ ...create, action: 'reset' }), env, http)).json();
    expect(calls[1]).toMatchObject({ method: 'PUT', url: 'https://db.test/auth/v1/admin/users/u5', body: { password: out.password } });
  });
  it('refuses visitors, bad requests and unknown sites', async () => {
    const { calls, http } = server({});
    expect((await handle(ask(create, {}), env, http)).status).toBe(401);
    for (const b of [null, {}, { ...create, staff: 'x' }, { ...create, action: 'drop' }]) expect((await handle(ask(b), env, http)).status).toBe(400);
    expect(calls).toHaveLength(0);
    expect((await handle(ask(create, { origin: 'https://evil.test' }), env, http)).headers.get('access-control-allow-origin')).toBe('https://salon.xelorsoft.com');
  });
  it('makes passwords that are easy to read and all different', () => {
    const made = Array.from({ length: 500 }, generatePassword);
    for (const p of made) expect(p).toMatch(/^(?=.*[a-z])(?=.*[A-Z])(?=.*[2-9])[a-hjkmnp-zA-HJKMNP-Z2-9]{4}-[a-hjkmnp-zA-HJKMNP-Z2-9]{4}$/);
    expect(new Set(made).size).toBe(500);
  });
});

it('a username maps to its login address; emails are left alone', () => {
  expect(loginEmail(' Anu.Glow ')).toBe('anu.glow@staff.xelorsoft.com');
  expect(loginEmail('owner@gmail.com ')).toBe('owner@gmail.com');
  expect([isUsername('anu.glow'), isUsername('owner@gmail.com'), isUsername(' ')]).toEqual([true, false, false]);
  expect(loginUrl('anu.glow', 'https://salon.xelorsoft.com')).toBe('https://salon.xelorsoft.com/login?u=anu.glow');
});
it('the WhatsApp message has the login in both languages', () => {
  const c = { username: 'anu.glow', password: 'k7Qm-x3Fp', name: 'Anu Nair', phone: null, role: 'stylist' as const };
  for (const text of [credentialsText('en', c, 'Glow', 'https://x'), credentialsText('ml', c, 'Glow', 'https://x', true)]) {
    expect(text).toContain('Anu,'); expect(text).toContain('Username: anu.glow\nPassword: k7Qm-x3Fp');
  }
  expect(credentialsText('en', c, 'Glow', 'https://x', true)).toContain('has been changed');
});
