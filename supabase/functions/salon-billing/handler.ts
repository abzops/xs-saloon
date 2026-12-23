// XS Salon plan payments (Razorpay payment links). No imports, so it runs the same in
// Deno and in the unit tests. Two callers: the app (signed-in owner) and Razorpay's webhook.
export type Env = Record<'SUPABASE_URL' | 'SERVICE_KEY' | 'RAZORPAY_KEY_ID' | 'RAZORPAY_KEY_SECRET' | 'RAZORPAY_WEBHOOK_SECRET', string | undefined>;

const APP = 'https://salon.xelorsoft.com';
const CORS = { 'access-control-allow-origin': APP, 'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info', 'access-control-allow-methods': 'POST, OPTIONS', vary: 'origin' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } });
const UUID = /^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

class Shown extends Error {}

export async function signatureOk(raw: string, signature: string, secret: string): Promise<boolean> {
  if (!/^[0-9a-f]{64}$/i.test(signature)) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  const sig = Uint8Array.from(signature.match(/../g)!, (h) => parseInt(h, 16));
  return crypto.subtle.verify('HMAC', key, sig, new TextEncoder().encode(raw));
}

type Link = { id: string; status: string; amount_paid: number; short_url: string; payments?: { payment_id: string; status?: string }[] | null };

export async function handle(req: Request, env: Env, http: typeof fetch = fetch): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const db = async <T>(fn: string, args: object): Promise<T> => {
    const r = await http(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: 'POST',
      headers: { apikey: env.SERVICE_KEY!, authorization: `Bearer ${env.SERVICE_KEY}`, 'content-type': 'application/json' }, body: JSON.stringify(args) });
    const body = await r.text();
    if (r.ok) return (body ? JSON.parse(body) : null) as T;
    let e: { code?: string; message?: string } = {};
    try { e = JSON.parse(body); } catch { /* not JSON */ }
    if (e.code === 'P0001' && e.message) throw new Shown(e.message);
    throw new Error(`db ${fn} ${r.status}`);
  };
  const razorpay = async (path: string, body?: object): Promise<Link> => {
    const r = await http(`https://api.razorpay.com/v1/payment_links/${path}`, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body),
      headers: { authorization: `Basic ${btoa(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`)}`, 'content-type': 'application/json' } });
    if (!r.ok) throw new Error(`razorpay ${r.status}`);
    return await r.json() as Link;
  };

  try {
    const raw = await req.text();

    // ── Razorpay webhook. The account is shared, so links we don't know are ignored.
    const signature = req.headers.get('x-razorpay-signature');
    if (signature !== null) {
      if (!env.RAZORPAY_WEBHOOK_SECRET || !(await signatureOk(raw, signature, env.RAZORPAY_WEBHOOK_SECRET))) return json({ error: 'Bad signature' }, 401);
      const e = JSON.parse(raw);
      const link = e.payload?.payment_link?.entity, pay = e.payload?.payment?.entity;
      if (e.event !== 'payment_link.paid' || !link?.id || !pay?.id) return json({ result: 'ignored' });
      return json({ result: await db<string>('saas_paid', { p_link: link.id, p_payment: pay.id, p_amount: link.amount_paid }) });
    }

    // ── The app
    const auth = req.headers.get('authorization') ?? '';
    const who = await http(`${env.SUPABASE_URL}/auth/v1/user`, { headers: { apikey: env.SERVICE_KEY!, authorization: auth } });
    if (!who.ok) return json({ error: 'Please sign in again' }, 401);
    const user = await who.json() as { id: string; email?: string };
    let b: { action?: string; salon?: string; plan?: string; period?: string } = {};
    try { b = JSON.parse(raw); } catch { /* handled below */ }
    if (!b.salon || !UUID.test(b.salon)) return json({ error: 'Salon not found' }, 400);
    if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) return json({ error: 'Online payment is not open yet. Write to support@xelorsoft.com and we will set up your plan.' }, 503);

    if (b.action === 'start') {
      const p = await db<{ id: string; amount_paise: number; plan: string; period: string; url: string | null; salon: string; slug: string }>('saas_start', { p_salon: b.salon, p_user: user.id, p_plan: b.plan ?? '', p_period: b.period ?? '' });
      if (p.url) return json({ url: p.url });
      const link = await razorpay('', {
        amount: p.amount_paise, currency: 'INR', reference_id: p.id, expire_by: Math.floor(Date.now() / 1000) + 86_400,
        description: `XS Salon ${p.plan[0].toUpperCase()}${p.plan.slice(1)}, one ${p.period}, for ${p.salon}`, notes: { product: 'xs-salon', app: 'xs-salon', salon_id: b.salon, plan: p.plan, period: p.period },
        ...(user.email ? { customer: { email: user.email } } : {}), notify: { sms: false, email: false }, reminder_enable: false,
        callback_url: `${APP}/s/${p.slug}/plan?paid=1`, callback_method: 'get',
      });
      await db('saas_attach', { p_id: p.id, p_link: link.id, p_url: link.short_url, p_test: env.RAZORPAY_KEY_ID.startsWith('rzp_test_') });
      return json({ url: link.short_url });
    }
    // Asks Razorpay directly, so a late or lost webhook never leaves a paid salon locked.
    if (b.action === 'check') {
      let paid = false;
      for (const id of await db<string[]>('saas_open_links', { p_salon: b.salon, p_user: user.id })) {
        const link = await razorpay(encodeURIComponent(id));
        const pay = link.payments?.[0]?.payment_id;
        if (link.status !== 'paid' || !pay) continue;
        await db('saas_paid', { p_link: id, p_payment: pay, p_amount: link.amount_paid });
        paid = true;
      }
      return json({ paid });
    }
    return json({ error: 'Unknown request' }, 400);
  } catch (e) {
    if (e instanceof Shown) return json({ error: e.message }, 400);
    console.error(e instanceof Error ? e.message : 'failed');
    return json({ error: 'Payment could not be started. Please try again in a minute.' }, 502);
  }
}
