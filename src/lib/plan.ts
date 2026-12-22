import type { Subscription } from './types';

/** Shown on the public site. The amount charged always comes from the database (saas_prices). */
export type PlanCode = 'starter' | 'growth' | 'pro';
export type Feature = 'online_booking' | 'inventory' | 'reports_full';
export const PLANS: { code: PlanCode; name: string; month: number; year: number; forWho: string; features: Feature[]; points: string[] }[] = [
  { code: 'starter', name: 'Starter', month: 49900, year: 499000, forWho: 'For one chair to a small team', features: [],
    points: ['Calendar, clients and staff leave', 'Bills with GST and a UPI code', 'WhatsApp messages in English or Malayalam', 'Daily sales, GST and expenses', '2 staff logins'] },
  { code: 'growth', name: 'Growth', month: 99900, year: 999000, forWho: 'For salons filling more chairs', features: ['online_booking', 'inventory', 'reports_full'],
    points: ['Everything in Starter', 'Your own online booking page', 'Stock with low-stock alerts', 'Commission and results for each stylist', 'Top services and products', '5 staff logins'] },
  { code: 'pro', name: 'Pro', month: 199900, year: 1999000, forWho: 'For large teams', features: ['online_booking', 'inventory', 'reports_full'],
    points: ['Everything in Growth', 'Unlimited staff logins'] },
];
export const planName = (code: string) => PLANS.find((p) => p.code === code)?.name ?? 'Pro';
const DAY = 86_400_000, GRACE = 3;

export type Access = { state: 'free' | 'trial' | 'paid' | 'grace' | 'ended'; until: string | null; daysLeft: number; hadPlan: boolean; plan: PlanCode };

/** Mirrors can_write() and plan_of() in the database. */
export function planAccess(s: Subscription | null, now = Date.now()): Access {
  if (!s) return { state: 'ended', until: null, daysLeft: 0, hadPlan: false, plan: 'pro' };
  const trial = Date.parse(s.trial_ends_at), paid = s.paid_until ? Date.parse(s.paid_until) : 0;
  const left = (t: number) => Math.max(0, Math.ceil((t - now) / DAY));
  const hadPlan = paid > 0;
  const plan: PlanCode = s.complimentary || !hadPlan || now < trial ? 'pro' : s.plan as PlanCode;
  if (s.complimentary) return { state: 'free', until: null, daysLeft: Infinity, hadPlan, plan };
  // a plan bought during the trial starts when the trial ends
  if (now < paid) return { state: 'paid', until: s.paid_until, daysLeft: left(paid), hadPlan, plan };
  if (now < trial) return { state: 'trial', until: s.trial_ends_at, daysLeft: left(trial), hadPlan, plan };
  if (hadPlan && now < paid + GRACE * DAY) return { state: 'grace', until: s.paid_until, daysLeft: left(paid + GRACE * DAY), hadPlan, plan };
  return { state: 'ended', until: hadPlan ? s.paid_until : s.trial_ends_at, daysLeft: 0, hadPlan, plan };
}
export const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;
