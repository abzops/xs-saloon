// XS Salon staff logins (from XS Arena): a username and password made by the owner, no email or sign-up.
//   { action: 'create' | 'reset', salon, staff } → { username, password, name, phone, role }
// No imports, so it runs the same in Deno and in the unit tests.
//
// Every permission check runs in the database as the signed-in owner (migration 0007). The service key is
// used only after that, to make the account or set its password. Passwords are made here, returned once
// and never stored or logged.
export type Env = Record<'SUPABASE_URL' | 'SERVICE_KEY' | 'ANON_KEY', string | undefined>;

const ORIGINS = ['https://salon.xelorsoft.com', 'http://localhost:5173', 'http://localhost:4173'];
const UUID = /^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

/** Easy to read out and type on a phone: no 0/O, 1/l/I. For example "k7Qm-x3Fp". */
export function generatePassword(): string {
  const all = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const fair = Math.floor(256 / all.length) * all.length; // bytes above this are skipped, so every character is equally likely
  for (;;) {
    const pw = [...crypto.getRandomValues(new Uint8Array(16))].filter((b) => b < fair).slice(0, 8).map((b) => all[b % all.length]).join('');
    if (pw.length === 8 && /[a-z]/.test(pw) && /[A-Z]/.test(pw) && /[2-9]/.test(pw)) return `${pw.slice(0, 4)}-${pw.slice(4)}`;
  }
}

type Person = { username: string; name: string; phone: string | null; role: string };

export async function handle(req: Request, env: Env, http: typeof fetch = fetch): Promise<Response> {
  const origin = req.headers.get('origin') ?? '';
  const cors = { 'access-control-allow-origin': ORIGINS.includes(origin) ? origin : ORIGINS[0], 'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info',
    'access-control-allow-methods': 'POST, OPTIONS', vary: 'origin' };
  // A password in a response must never be kept in a cache.
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json', 'cache-control': 'no-store' } });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const apikey = req.headers.get('apikey') ?? env.ANON_KEY ?? '';

  const asOwner = async <T>(fn: string, args: object): Promise<T> => {
    const r = await http(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: 'POST',
      headers: { apikey, authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(args) });
    const body = await r.json().catch(() => null) as { code?: string; message?: string } | null;
    if (r.ok) return body as T;
    if (r.status === 401) throw new ApiError('Please sign in again', 401);
    if (body?.code === '42501') throw new ApiError('You do not have permission to do this', 403);
    if (body?.code === 'P0001' && body.message) throw new ApiError(body.message, 400); // written for owners
    throw new Error(`db ${fn} ${r.status}`);
  };
  const admin = async (method: string, path: string, body?: object): Promise<{ id?: string }> => {
    const r = await http(`${env.SUPABASE_URL}/auth/v1/admin/users${path}`, { method, body: body && JSON.stringify(body),
      headers: { apikey: env.SERVICE_KEY!, authorization: `Bearer ${env.SERVICE_KEY}`, 'content-type': 'application/json' } });
    const out = await r.json().catch(() => ({})) as { id?: string; msg?: string; message?: string };
    if (r.ok) return out;
    if (/already|exists|registered/i.test(out.msg ?? out.message ?? '')) throw new ApiError('That username was just taken. Please try again.', 409);
    throw new Error(`auth ${method} ${r.status}`);
  };

  try {
    if (!token || !apikey) throw new ApiError('Please sign in again', 401);
    let b: { action?: string; salon?: string; staff?: string } | null = null;
    try { b = await req.json(); } catch { /* handled below */ }
    if (!b?.salon || !b.staff || !UUID.test(b.salon) || !UUID.test(b.staff)) throw new ApiError('Team member not found', 400);
    if (!env.SERVICE_KEY) throw new ApiError('Staff logins are not set up yet. Write to support@xelorsoft.com.', 503);
    const who = { p_salon: b.salon, p_staff: b.staff };
    const show = (p: Person, password: string) => json({ username: p.username, password, name: p.name, phone: p.phone, role: p.role });

    if (b.action === 'create') {
      const p = await asOwner<Person & { email: string }>('prepare_staff_login', who);
      const password = generatePassword();
      const { id } = await admin('POST', '', { email: p.email, password, email_confirm: true, user_metadata: { display_name: p.name },
        app_metadata: { xs_staff_salon: b.salon, xs_staff_row: b.staff, xs_staff_login: true } });
      if (!id) throw new Error('auth returned no user');
      try {
        await asOwner('attach_staff_login', { ...who, p_user: id, p_username: p.username });
      } catch (e) {
        await admin('DELETE', `/${id}`).catch(() => console.error('staff-login: unused account left behind', id));
        throw e;
      }
      return show(p, password);
    }
    if (b.action === 'reset') {
      const p = await asOwner<Person & { user_id: string }>('prepare_staff_password_reset', who);
      const password = generatePassword();
      await admin('PUT', `/${p.user_id}`, { password });
      return show(p, password);
    }
    throw new ApiError('Unknown request', 400);
  } catch (e) {
    if (e instanceof ApiError) return json({ error: e.message }, e.status);
    console.error('staff-login', e instanceof Error ? e.message : 'failed');
    return json({ error: 'The login could not be made. Please try again.' }, 502);
  }
}
