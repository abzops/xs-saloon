import type { Page } from '@playwright/test';

const now = Date.now();
export const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const TOKEN = id(77);
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const at = (h: number, m = 0) => new Date(`${today}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00+05:30`).toISOString();
const PERMS: Record<string, string[]> = {
  owner: ['calendar.manage', 'billing.create', 'billing.void', 'clients.manage', 'services.manage', 'inventory.manage', 'expenses.manage', 'reports.view', 'staff.manage', 'settings.manage'],
  stylist: ['calendar.manage'],
};
const salon = { id: id(1), name: 'Glow Studio', slug: 'glow', phone: '+910000000000', email: null, address: 'Main Street', city: null, timezone: 'Asia/Kolkata', currency: 'INR',
  gstin: null, gst_enabled: true, gst_rate_bp: 500, prices_include_tax: true, open_time: '09:00:00', close_time: '21:00:00', slot_minutes: 30, booking_enabled: true, booking_note: null,
  invoice_prefix: 'GS', invoice_seq: 41, client_seq: 9, status: 'active', is_demo: false, upi_id: 'glow@okbank', onboarded_at: null, created_at: at(9) };
export const person = (n: number, name: string, color: string, role = 'stylist') => ({ id: id(n), salon_id: id(1), user_id: null, role, display_name: name, title: null, phone: null, email: null, username: null as string | null, color,
  commission_bp: 1000, product_commission_bp: 500, bookable: true, work_days: [0, 1, 2, 3, 4, 5, 6], work_start: null, work_end: null, sort: n, status: 'active' });
const client = { id: id(30), salon_id: id(1), client_no: 1, full_name: 'Lakshmi Nair', phone: '+910000000001', email: null, gender: 'female', date_of_birth: null, anniversary: null, notes: null,
  tags: [], source: 'walk_in', marketing_opt_in: true, visit_count: 4, total_spent_paise: 640000, last_visit_at: at(9), status: 'active', created_at: at(9) };
const services = [['Haircut', 45, 60000], ['Hair spa', 60, 105000], ['Global colour', 120, 250000]].map(([name, d, p], i) => ({ id: id(20 + i), salon_id: id(1), category_id: id(10), name,
  description: null, duration_min: d, price_paise: p, gender: 'unisex', online_bookable: true, sort: i, status: 'active' }));
const products = [{ id: id(40), salon_id: id(1), name: 'Argan oil shampoo', brand: null, sku: null, kind: 'retail', price_paise: 118000, cost_paise: 60000, stock_qty: 6, reorder_level: 2, unit: 'bottle', status: 'active', gst_rate_bp: 1800 }];
const appts = [[2, 10, 0], [3, 11, 30], [4, 14, 0]].map(([s, h, i], k) => ({ id: id(50 + k), salon_id: id(1), client_id: client.id, staff_id: id(s), start_at: at(h), end_at: at(h + 1), status: k ? 'booked' : 'confirmed',
  source: 'online', notes: null, cancel_reason: null, invoice_id: null, created_at: at(9), clients: client, appointment_services: [{ id: id(60 + k), service_id: id(20), name: 'Haircut', duration_min: 60, price_paise: 60000, sort: i }] }));

export type Calls = { fn: string; body: Record<string, unknown> }[];

/** Serves every API call the app makes and records what it tried to write. */
export async function stub(page: Page, role?: 'owner' | 'stylist', over: Record<string, unknown> = {}, sub: Record<string, unknown> = {}, userMeta: Record<string, unknown> = {}): Promise<Calls> {
  const calls: Calls = [];
  if (!over.easy) await page.addInitScript(() => { if (!localStorage.getItem('xs-view')) localStorage.setItem('xs-view', 'full'); });
  const uid = id(99);
  if (role) {
    const b = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const exp = Math.floor(now / 1000) + 86400;
    const session = { access_token: `${b({ alg: 'HS256' })}.${b({ sub: uid, exp, role: 'authenticated' })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp,
      user: { id: uid, email: 'test@example.com', aud: 'authenticated', app_metadata: userMeta, user_metadata: {}, created_at: at(9) } };
    await page.addInitScript((s) => localStorage.setItem('sb-rcsqahulcjzdacmvqvem-auth-token', JSON.stringify(s)), session);
  }
  const cl = { ...client, ...(over.client as object) }, sal = { ...salon, ...(over.salon as object) };
  const me = { ...person(2, 'Anu', '#EB6834', role ?? 'owner'), user_id: uid, ...(over.me as object) };
  const team = [me, person(3, 'Rinu', '#2A78D6'), person(4, 'Sajith', '#1BAF7A'), ...((over.team as ReturnType<typeof person>[]) ?? [])];
  const money = role === 'owner' ? { revenue_today: 1845000, collected_today: 1845000, bills_today: 23, methods_today: { upi: 1135000, cash: 710000 }, dues_paise: 120000, revenue_month: 32000000, expenses_month: 9000000, last7: [] } : {};
  let cancelled = false;
  const fns: Record<string, unknown> = {
    claim_invites: 0, my_salons: [{ salon_id: id(1), name: salon.name, slug: 'glow', role, city: null }],
    dashboard_summary: { today, appts_today: 3, appts_by_status: { booked: 2, confirmed: 1 }, online_today: 2, new_clients_month: 5, clients_total: 60, low_stock: 1, birthdays_week: [], ...money },
    public_salon: { ...salon, note: null, demo: false, today, categories: [{ id: id(10), name: 'Hair' }], services, staff: team.map((s) => ({ id: s.id, name: s.display_name, title: null, color: s.color })) },
    public_slots: ['10:00', '10:30', '15:00'],
    public_book: { ref: 'ABC123', token: TOKEN, salon: salon.name, phone: salon.phone, start: `${today}T10:30`, staff: 'Anu', total_paise: 60000 },
    save_staff: id(3), staff_login_room: { used: 1, limit: null },
    checkout: { invoice_id: id(70) }, add_time_off: { id: id(80), clashes: 1 },
    sales_report: { totals: { bills: 2, gross: 1, discount: 0, tax: 23000, net: 223000, tips: 0, avg_bill: 111500, due: 0 }, service_revenue: 105000, product_revenue: 118000, expenses: 0,
      by_day: [{ d: today, v: 223000, n: 2 }], by_method: [{ method: 'upi', amount: 223000 }], by_staff: [{ id: id(2), name: 'Nair, Anu', color: '#EB6834', revenue: 223000, services: 1, products: 1, commission: 10000, bills: 2 }],
      top_services: [], top_products: [], new_clients: 1, appointments: {} },
    gst_report: [{ rate: 500, taxable: 100000, tax: 5000 }, { rate: 1800, taxable: 100000, tax: 18000 }],
    ...over,
  };
  const tables: Record<string, unknown[]> = {
    salons: (over.salons as unknown[]) ?? [sal], salon_staff: team, salon_subscriptions: [{ salon_id: id(1), plan: 'trial', status: 'trialing', trial_ends_at: new Date(now + 9 * 864e5).toISOString(), paid_until: null, complimentary: false, ...sub }],
    saas_prices: [['starter', 499], ['growth', 999], ['pro', 1999]].flatMap(([plan, r]) => [{ plan, period: 'month', amount_paise: Number(r) * 100 }, { plan, period: 'year', amount_paise: Number(r) * 1000 }]), saas_payments: (over.saas_payments as unknown[]) ?? [],
    role_permissions: (PERMS[role ?? 'owner'] ?? []).map((permission) => ({ permission })), services: (over.services as unknown[]) ?? services, service_categories: (over.service_categories as unknown[]) ?? [{ id: id(10), salon_id: id(1), name: 'Hair', sort: 1 }],
    products: (over.products as unknown[]) ?? products, clients: [cl], appointments: appts.map((a, i) => ({ ...a, clients: cl, ...((over.appts as object[]) ?? [])[i] })), time_off: (over.time_off as unknown[]) ?? [], expenses: (over.expenses as unknown[]) ?? [], stock_moves: (over.stock_moves as unknown[]) ?? [],
    invoices: role === 'stylist' ? [] : [{ id: id(70), invoice_no: 'GS-2612-0042', created_at: at(12), status: 'paid', subtotal_paise: 223000, discount_paise: 0, taxable_paise: 200000, tax_paise: 23000, total_paise: 223000, tip_paise: 0,
      paid_paise: 223000, gst_rate_bp: 500, notes: null, void_reason: null, client_id: cl.id, clients: cl, ...(over.invoice as object), payments: [{ id: id(71), method: 'upi', amount_paise: 223000, status: 'ok', created_at: at(12) }],
      invoice_items: [{ id: id(72), kind: 'service', name: 'Hair spa', qty: 1, total_paise: 105000, staff_id: id(2), sort: 1, gst_rate_bp: 500, taxable_paise: 100000, tax_paise: 5000 },
        { id: id(73), kind: 'product', name: 'Argan oil shampoo', qty: 1, total_paise: 118000, staff_id: id(2), sort: 2, gst_rate_bp: 1800, taxable_paise: 100000, tax_paise: 18000 }] }],
  };
  await page.route('https://*.supabase.co/**', async (route) => {
    const req = route.request();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors });
    const send = (body: unknown, status = 200) => route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
    const path = new URL(req.url()).pathname;
    const fn = path.match(/\/rpc\/(\w+)$/)?.[1];
    if (fn) {
      calls.push({ fn, body: req.postDataJSON() ?? {} });
      if (fn === 'public_cancel') { cancelled = true; return send(null); }
      if (fn === 'public_booking' && !over.public_booking) return send({ ref: 'ABC123', salon: salon.name, slug: 'glow', phone: salon.phone, address: 'Main Street', city: null, status: cancelled ? 'cancelled' : 'booked',
        start: `${today}T10:30`, staff: 'Anu', services: ['Haircut'], total_paise: 60000, can_cancel: !cancelled });
      const v = fns[fn] ?? null;
      return v instanceof Error ? send({ code: 'P0001', message: v.message }, 400) : send(v);
    }
    if (path.endsWith('/functions/v1/salon-billing')) {
      const body = req.postDataJSON();
      calls.push({ fn: `billing:${body.action}`, body });
      return send(body.action === 'start' ? { url: 'http://127.0.0.1:4173/theme.js?razorpay' } : { paid: true });
    }
    if (path.endsWith('/functions/v1/staff-login')) {
      const body = req.postDataJSON();
      calls.push({ fn: `staff:${body.action}`, body });
      const v = over.staffLogin;
      return v instanceof Error ? send({ error: v.message }, 400) : send({ username: 'meera.glow', password: 'k7Qm-x3Fp', name: 'Meera Das', phone: '+910000000002', role: 'stylist' });
    }
    const table = path.match(/\/rest\/v1\/(\w+)/)?.[1];
    if (!table) return send({});
    let rows = tables[table] ?? [];
    if (table === 'salon_staff' && req.url().includes('user_id=eq')) rows = [me];
    return send((req.headers().accept ?? '').includes('vnd.pgrst.object') ? rows[0] ?? null : rows);
  });
  return calls;
}
