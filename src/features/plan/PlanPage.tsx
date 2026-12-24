import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useSalon } from '../../app/salon';
import { BackLink, Empty, Loading, Notice, Segmented } from '../../components/ui';
import { formatDate, dateOf } from '../../lib/dates';
import { formatINR } from '../../lib/money';
import { planAccess, planName, PLANS, type PlanCode } from '../../lib/plan';
import { supabase } from '../../lib/supabase';
import { tr, trx, count, sayError } from '../../lib/tr';
import { useLang } from '../../lib/view';

type Period = 'month' | 'year';
type Paid = { id: string; plan: PlanCode; period: Period; amount_paise: number; paid_at: string; covers_to: string; payment_id: string };

/** Calls the billing function and shows its message as written. */
async function billing<T>(body: object): Promise<T> {
  const { data, error } = await supabase.functions.invoke('salon-billing', { body });
  if (!error) return data as T;
  const res = (error as { context?: Response }).context;
  const said = await res?.json?.().catch(() => null) as { error?: string } | null;
  throw new Error(said?.error ?? 'No connection. Check the internet and try again.');
}

export function PlanPage() {
  useLang();
  const { salon, role, subscription } = useSalon();
  const [params, setParams] = useSearchParams();
  const [period, setPeriod] = useState<Period>('month');
  const back = params.get('paid') === '1';
  const qc = useQueryClient();
  const owner = role === 'owner';
  const a = planAccess(subscription);
  const on = (iso: string) => formatDate(dateOf(iso, salon.timezone));

  const prices = useQuery({ queryKey: ['saas-prices'], enabled: owner, queryFn: async () => {
    const { data, error } = await supabase.from('saas_prices').select('*');
    if (error) throw error;
    return Object.fromEntries((data as { plan: PlanCode; period: Period; amount_paise: number }[]).map((p) => [`${p.plan} ${p.period}`, p.amount_paise])) as Record<string, number>;
  } });
  const history = useQuery({ queryKey: ['saas-payments', salon.id], enabled: owner, queryFn: async () => {
    const { data, error } = await supabase.from('saas_payments').select('id, plan, period, amount_paise, paid_at, covers_to, payment_id').eq('salon_id', salon.id).eq('status', 'paid').order('paid_at', { ascending: false });
    if (error) throw error;
    return data as Paid[];
  } });
  const check = useMutation({
    mutationFn: () => billing<{ paid: boolean }>({ action: 'check', salon: salon.id }),
    onSuccess: async () => { await Promise.all([qc.invalidateQueries({ queryKey: ['salon'] }), qc.invalidateQueries({ queryKey: ['saas-payments'] })]); },
  });
  const { mutate: runCheck } = check;
  useEffect(() => { if (back && owner) runCheck(); }, [back, owner, runCheck]);
  const pay = useMutation({
    mutationFn: (plan: PlanCode) => billing<{ url: string }>({ action: 'start', salon: salon.id, plan, period }),
    onSuccess: ({ url }) => { window.location.assign(url); },
  });

  const mine = a.hadPlan && subscription ? subscription.plan : null;
  const last = history.data?.[0];
  const justPaid = back && check.isSuccess && !!last && Date.now() - Date.parse(last.paid_at) < 36e5;
  const until = a.until ? on(a.until) : '', left = count(a.daysLeft, '{0} day', '{0} days');
  const status = {
    free: tr('This salon has full access from Xelorsoft.'),
    trial: tr('Free trial with every feature until {0}. {1} left. Pay any time and the days left are added on.', until, left),
    paid: tr('{0} plan, paid until {1}.', planName(subscription?.plan ?? ''), until),
    grace: tr('Your plan ended on {0}. Pay within {1} to keep working without a break.', until, left),
    ended: a.hadPlan ? tr('Your plan has ended. Everything is saved and you can still view and export it. Choose a plan to take bookings and bills again.') : tr('Your free trial has ended. Everything is saved and you can still view and export it. Choose a plan to take bookings and bills again.'),
  }[a.state];

  return (
    <div className="stack xl">
      <BackLink className="btn ghost small" to={`/s/${salon.slug}/settings`} style={{ justifySelf: 'start' }}>← {tr('Settings')}</BackLink>
      <div className="page-head"><h1>{tr('Plan')}</h1></div>
      {justPaid && <Notice tone="ok">{tr('Payment received. Thank you. {0} is paid until {1}.', salon.name, on(last.covers_to))}</Notice>}
      {back && !justPaid && (check.isPending || check.isIdle
        ? <Notice tone="info">{tr('Checking your payment…')}</Notice>
        : <Notice tone="warn"><span>{tr('We can\'t see the payment yet. If money left your account, wait a minute and check again. Don\'t pay twice.')}</span>{' '}
          <button className="btn small" onClick={() => runCheck()}>{tr('Check again')}</button></Notice>)}
      <Notice tone={a.state === 'ended' || a.state === 'grace' ? 'warn' : 'info'}>{status}</Notice>

      {!owner ? <Empty title={tr('Only the owner can pay')}>{tr('Ask the salon owner to choose a plan.')}</Empty>
        : prices.isPending ? <Loading rows={3} />
        : prices.error ? <Notice tone="bad">{sayError(prices.error)}</Notice> : (
          <section className="stack lg">
            <div style={{ justifySelf: 'start' }}><Segmented label={tr('Pay')} value={period} onChange={setPeriod} options={[{ value: 'month', label: tr('Monthly') }, { value: 'year', label: tr('Yearly') }]} /></div>
            <div className="plan-grid">
              {PLANS.map((p) => { const price = prices.data[`${p.code} ${period}`]; return (
                <div key={p.code} className="card plan-card">
                  <h2 className="plan-line">{p.name}{mine === p.code && <span className="badge ok">{tr('Your plan')}</span>}</h2>
                  <p className="muted">{trx(p.forWho)}</p>
                  <p className="plan-price"><b className="num">{formatINR(price)}</b> <span className="muted">{period === 'year' ? tr('for one year') : tr('for one month')}</span></p>
                  {period === 'year' ? <p className="plan-year"><span className="badge ok">{tr('2 months free')}</span> <span className="muted">{tr('You save {0}', formatINR(prices.data[`${p.code} month`] * 12 - price))}</span></p>
                    : <p className="muted">{tr('Yearly is {0}, with 2 months free.', formatINR(prices.data[`${p.code} year`]))}</p>}
                  <ul className="plan-points">{p.points.map((x) => <li key={x}><Check size={17} aria-hidden /> {trx(x)}</li>)}</ul>
                  <button className={`btn block xl${p.code === (mine ?? 'growth') ? ' primary' : ''}`} disabled={pay.isPending || pay.isSuccess} onClick={() => { if (back) setParams({}, { replace: true }); pay.mutate(p.code); }}>
                    {pay.isPending && pay.variables === p.code ? <span className="spinner" /> : tr('Pay {0}', formatINR(price))}</button>
                </div>); })}
            </div>
            {pay.error && <Notice tone="bad">{sayError(pay.error)}</Notice>}
            <p className="muted">{tr('Prices are for one salon. Stylists without a login are free on every plan. If you change plan, the days you already paid for are carried over at the new plan\'s price. Pay by UPI, card or netbanking through Razorpay. Nothing renews by itself: we remind you here before it ends.')}</p>
          </section>)}

      {!!history.data?.length && (
        <section className="stack">
          <h2>{tr('Payments')}</h2>
          <ul className="list card flush">{history.data.map((h) => (
            <li key={h.id} className="item" style={{ cursor: 'default' }}>
              <span className="main-col"><span className="title">{h.period === 'year' ? tr('{0}, one year, until {1}', planName(h.plan), on(h.covers_to)) : tr('{0}, one month, until {1}', planName(h.plan), on(h.covers_to))}</span>
                <span className="meta"><span>{tr('Paid {0}', on(h.paid_at))}</span><span>{h.payment_id}</span></span></span>
              <b className="num">{formatINR(h.amount_paise)}</b>
            </li>))}</ul>
        </section>)}
      {owner && <p className="muted">{tr('Questions about your plan? Write to support@xelorsoft.com.')}</p>}
    </div>
  );
}
