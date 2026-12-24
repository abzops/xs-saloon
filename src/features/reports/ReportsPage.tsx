import { useMutation, useQuery } from '@tanstack/react-query';
import { Download, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { useRefresh, useSalon } from '../../app/salon';
import { Locked } from '../../components/Locked';
import { ReasonSheet } from '../../components/salon';
import { Field, Loading, Notice, Sheet, useToast, Select } from '../../components/ui';
import { csvCell } from '../../lib/bill';
import { addDays, formatDate, formatDay, todayInSalon } from '../../lib/dates';
import { formatINR, parseINR } from '../../lib/money';
import { rpc, supabase } from '../../lib/supabase';
import { METHOD_LABEL, METHODS, type Method } from '../../lib/types';
import { BarList, ChartCard, ColumnChart, ShareBar } from '../analytics/charts';
import '../analytics/analytics.css';
import { tr, trx, count, sayError } from '../../lib/tr';
import { useLang } from '../../lib/view';

type Report = {
  totals: { bills: number; gross: number; discount: number; tax: number; net: number; tips: number; avg_bill: number; due: number };
  service_revenue: number; product_revenue: number; expenses: number;
  by_day: { d: string; v: number; n: number }[]; by_method: { method: Method; amount: number }[];
  by_staff: { id: string; name: string; color: string; revenue: number; services: number | null; products: number | null; commission: number | null; bills: number }[];
  top_services: { name: string; qty: number; revenue: number }[]; top_products: { name: string; qty: number; revenue: number }[];
  new_clients: number; appointments: Record<string, number>;
};
type Expense = { id: string; category: string; amount_paise: number; expense_date: string; method: Method; description: string | null };
const EXP_CATS = ['Rent', 'Salaries', 'Electricity', 'Products & supplies', 'Marketing', 'Maintenance', 'Internet & phone', 'Other'];
const METHOD_COLOR: Record<Method, string> = { upi: 'var(--viz-1)', cash: 'var(--viz-3)', card: 'var(--viz-2)', bank: 'var(--viz-4)', other: 'var(--viz-other)' };
const short = (p: number) => { const r = p / 100; return r >= 1e5 ? `₹${(r / 1e5).toFixed(1)}L` : r >= 1e3 ? `₹${Math.round(r / 1e3)}k` : `₹${Math.round(r)}`; };

export function ReportsPage() {
  useLang();
  const { salon, can, has } = useSalon();
  const full = has('reports_full');
  const today = todayInSalon(salon.timezone);
  const monthStart = `${today.slice(0, 8)}01`;
  const lastMonthEnd = addDays(monthStart, -1);
  const presets = [
    { k: 'today', label: tr('Today'), from: today, to: today },
    { k: '7', label: tr('{0} days', 7), from: addDays(today, -6), to: today },
    { k: 'month', label: tr('This month'), from: monthStart, to: today },
    { k: 'last', label: tr('Last month'), from: `${lastMonthEnd.slice(0, 8)}01`, to: lastMonthEnd },
    { k: '90', label: tr('{0} days', 90), from: addDays(today, -89), to: today },
  ];
  const [range, setRange] = useState({ from: monthStart, to: today });
  const [adding, setAdding] = useState(false);
  const report = useQuery({
    queryKey: ['report', salon.id, range.from, range.to],
    queryFn: () => rpc<Report>('sales_report', { p_salon: salon.id, p_from: range.from, p_to: range.to }),
  });
  const expenses = useQuery({
    queryKey: ['report', salon.id, 'expenses', range.from, range.to],
    queryFn: async () => {
      const { data, error } = await supabase.from('expenses').select('*').eq('salon_id', salon.id).eq('status', 'ok')
        .gte('expense_date', range.from).lte('expense_date', range.to).order('expense_date', { ascending: false });
      if (error) throw error;
      return data as Expense[];
    },
  });
  const gst = useQuery({
    queryKey: ['report', salon.id, 'gst', range.from, range.to],
    queryFn: () => rpc<{ rate: number; taxable: number; tax: number }[]>('gst_report', { p_salon: salon.id, p_from: range.from, p_to: range.to }),
  });
  const r = report.data;
  const commission = r ? r.by_staff.reduce((a, s) => a + (s.commission ?? 0), 0) : 0;
  const profit = r ? r.totals.net - r.totals.tax - r.expenses - commission : 0;

  function csv() {
    if (!r) return;
    const rows = [['Date', 'Bills', 'Net sales (INR)'], ...r.by_day.map((x) => [x.d, x.n, (x.v / 100).toFixed(2)]), [],
      ...(full ? [['Team member', 'Revenue', 'Services', 'Products', 'Commission']] : []),
      ...r.by_staff.map((s) => [s.name, (s.revenue / 100).toFixed(2), ((s.services ?? 0) / 100).toFixed(2), ((s.products ?? 0) / 100).toFixed(2), ((s.commission ?? 0) / 100).toFixed(2)]),
      ...(gst.data?.length ? [[], ['GST rate', 'Taxable value', 'CGST', 'SGST', 'Total GST'],
        ...gst.data.map((g) => [`${g.rate / 100}%`, (g.taxable / 100).toFixed(2), (g.tax / 200).toFixed(2), (g.tax / 200).toFixed(2), (g.tax / 100).toFixed(2)])] : [])];
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map((x) => x.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = `xs-salon-${range.from}-to-${range.to}.csv`;
    a.click();
  }

  return (
    <div className="stack lg">
      <div className="page-head">
        <h1>{tr('Reports')}</h1>
        {r && <button className="btn" onClick={csv} aria-label={tr('Export CSV')}><Download size={18} /> <span className="btn-text">{tr('Export')}</span></button>}
        {can('expenses.manage') && <button className="btn primary" onClick={() => setAdding(true)} aria-label={tr('Add expense')}><Plus size={18} /> <span className="btn-text">{tr('Expense')}</span></button>}
      </div>
      <div className="row">
        <div className="chips">{presets.map((p) => <button key={p.k} type="button" className="chip" aria-pressed={range.from === p.from && range.to === p.to} onClick={() => setRange({ from: p.from, to: p.to })}>{p.label}</button>)}</div>
        <div className="row">
          <input type="date" className="input" style={{ width: 'auto', minHeight: 40 }} value={range.from} onChange={(e) => e.target.value && setRange({ ...range, from: e.target.value })} aria-label={tr('From')} />
          <span className="muted">{tr('to')}</span>
          <input type="date" className="input" style={{ width: 'auto', minHeight: 40 }} value={range.to} onChange={(e) => e.target.value && setRange({ ...range, to: e.target.value })} aria-label={tr('To')} />
        </div>
      </div>

      {report.isPending ? <Loading rows={6} /> : report.error ? <Notice tone="bad">{sayError(report.error)}</Notice> : r && (
        <>
          <div className="tiles analytics-kpis">
            <div className="tile"><span className="label">{tr('Net sales')}</span><span className="value num">{formatINR(r.totals.net)}</span><span className="sub">{count(r.totals.bills, '{0} bill', '{0} bills')} · {tr('avg {0}', formatINR(r.totals.avg_bill))}</span></div>
            <div className="tile"><span className="label">{tr('Services')} · {tr('Products')}</span><span className="value num">{short(r.service_revenue)} · {short(r.product_revenue)}</span><span className="sub">{tr('Discounts {0}', formatINR(r.totals.discount))}</span></div>
            <div className="tile"><span className="label">{tr('Expenses')}</span><span className="value num">{formatINR(r.expenses)}</span><span className="sub">{full ? tr('Commission {0}', formatINR(commission)) : tr('recorded in this period')}</span></div>
            <div className="tile"><span className="label">{tr('Estimated profit')}</span><span className="value num">{profit < 0 ? <span className="neg">{formatINR(profit)}</span> : formatINR(profit)}</span><span className="sub">{full ? tr('after GST, expenses, commission') : tr('after GST and expenses')}</span></div>
          </div>

          <div className="viz-cards">
            <ChartCard wide title={tr('Sales by day')} headline={<><b>{r.new_clients}</b> {tr('new clients')} · <b>{r.appointments.completed ?? 0}</b> {tr('completed visits')} · <b>{r.appointments.no_show ?? 0}</b> {tr('no-shows')}</>}
              table={{ head: [tr('Day'), tr('Bills'), tr('Sales')], rows: r.by_day.map((x) => [formatDate(x.d), x.n, formatINR(x.v)]) }}>
              {r.by_day.length ? <ColumnChart label={tr('Sales by day')} categories={r.by_day.map((x) => formatDay(x.d, { day: 'numeric', month: 'short' }))}
                series={[{ key: 'sales', label: tr('Sales'), color: 'var(--viz-1)', values: r.by_day.map((x) => x.v) }]} format={formatINR} tick={short} /> : <p className="muted">{tr('No sales in this period.')}</p>}
            </ChartCard>
            {full && <ChartCard title={tr('Team performance')} headline={tr('Revenue credited to each team member')}
              table={{ head: [tr('Team member'), tr('Bills'), tr('Revenue'), tr('Commission')], rows: r.by_staff.map((s) => [s.name, s.bills, formatINR(s.revenue), formatINR(s.commission ?? 0)]) }}>
              <BarList format={formatINR} rows={r.by_staff.map((s) => ({ label: s.name, value: s.revenue, note: tr('Commission {0}', formatINR(s.commission ?? 0)) }))} />
            </ChartCard>}
            <ChartCard title={tr('Payment methods')} headline={tr('{0} collected', formatINR(r.by_method.reduce((a, m) => a + m.amount, 0)))}>
              <ShareBar label={tr('Payment methods')} format={formatINR} parts={r.by_method.map((m) => ({ label: trx(METHOD_LABEL[m.method]), value: m.amount, color: METHOD_COLOR[m.method] }))} />
            </ChartCard>
            {full && <><ChartCard title={tr('Top services')} table={{ head: [tr('Service'), tr('Count'), tr('Revenue')], rows: r.top_services.map((s) => [s.name, Number(s.qty), formatINR(s.revenue)]) }}>
              <BarList format={formatINR} rows={r.top_services.map((s) => ({ label: s.name, value: s.revenue, note: `×${Number(s.qty)}` }))} empty={tr('No services sold in this period.')} />
            </ChartCard>
            <ChartCard title={tr('Top products')} table={{ head: [tr('Product'), tr('Count'), tr('Revenue')], rows: r.top_products.map((s) => [s.name, Number(s.qty), formatINR(s.revenue)]) }}>
              <BarList color="var(--viz-3)" format={formatINR} rows={r.top_products.map((s) => ({ label: s.name, value: s.revenue, note: `×${Number(s.qty)}` }))} empty={tr('No products sold in this period.')} />
            </ChartCard></>}
          </div>

          {!full && <Locked title={tr('See who and what earns most')}>{tr('Commission and results for each stylist, plus your top services and products.')}</Locked>}
          {!!gst.data?.length && (
            <section className="stack">
              <h2>{tr('GST collected')}</h2>
              <ul className="list card flush">{gst.data.map((g) => (
                <li key={g.rate} className="item" style={{ cursor: 'default' }}>
                  <span className="main-col"><span className="title">{tr('At {0}%', g.rate / 100)}</span><span className="meta"><span>{tr('Taxable value {0}', formatINR(g.taxable))}</span></span></span>
                  <b className="num">{formatINR(g.tax)}</b>
                </li>))}</ul>
            </section>
          )}
          <ExpenseList expenses={expenses.data ?? []} />
        </>
      )}
      {adding && <ExpenseSheet onClose={() => setAdding(false)} />}
    </div>
  );
}

function ExpenseList({ expenses }: { expenses: Expense[] }) {
  useLang();
  const { salon, can } = useSalon();
  const refresh = useRefresh();
  const toast = useToast();
  const [removing, setRemoving] = useState<Expense | null>(null);
  return (
    <section className="stack">
      <div className="row" style={{ justifyContent: 'space-between' }}><h2>{tr('Expenses')}</h2><b className="num">{formatINR(expenses.reduce((a, e) => a + e.amount_paise, 0))}</b></div>
      {!expenses.length ? <p className="muted">{tr('No expenses recorded in this period.')}</p> : (
        <ul className="list card flush">{expenses.map((e) => (
          <li key={e.id} className="item" style={{ cursor: 'default' }}>
            <span className="main-col"><span className="title">{trx(e.category)}</span>
              <span className="meta"><span>{formatDate(e.expense_date)}</span><span>{trx(METHOD_LABEL[e.method])}</span>{e.description && <span>{e.description}</span>}</span></span>
            <span className="row" style={{ flexWrap: 'nowrap' }}><b className="num">{formatINR(e.amount_paise)}</b>
            {can('expenses.manage') && <button className="btn ghost icon-btn" onClick={() => setRemoving(e)} aria-label={tr('Remove expense')}><X size={18} /></button>}</span>
          </li>
        ))}</ul>
      )}
      {removing && <ReasonSheet title={tr('Remove expense')} confirmLabel={tr('Remove expense')} warning={tr('{0}: {1} will no longer count in reports.', trx(removing.category), formatINR(removing.amount_paise))}
        onClose={() => setRemoving(null)}
        onConfirm={(reason) => rpc('void_expense', { p_salon: salon.id, p_expense: removing.id, p_reason: reason }).then(() => refresh('report', 'dashboard')).then(() => toast(tr('Expense removed')))} />}
    </section>
  );
}

function ExpenseSheet({ onClose }: { onClose: () => void }) {
  useLang();
  const { salon } = useSalon();
  const refresh = useRefresh();
  const toast = useToast();
  const [f, setF] = useState({ category: EXP_CATS[0], amount: '', date: todayInSalon(salon.timezone), method: 'upi' as Method, description: '' });
  const paise = parseINR(f.amount);
  const save = useMutation({
    mutationFn: () => rpc('record_expense', { p_salon: salon.id, p_category: f.category, p_amount_paise: paise, p_expense_date: f.date, p_method: f.method, p_description: f.description || null }),
    onSuccess: async () => { await refresh('report', 'dashboard'); toast(tr('Expense saved')); onClose(); },
  });
  return (
    <Sheet title={tr('Record expense')} onClose={onClose}>
      <form className="stack lg" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <div className="grid-2">
          <Field label={tr('Category')}><Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{EXP_CATS.map((c) => <option key={c} value={c}>{trx(c)}</option>)}</Select></Field>
          <Field label={tr('Amount (₹)')} error={f.amount && !paise ? tr('Enter a valid amount') : null}><input className="input num" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
        </div>
        <div className="grid-2">
          <Field label={tr('Date')}><input className="input" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
          <Field label={tr('Paid by')}><Select value={f.method} onChange={(e) => setF({ ...f, method: e.target.value as Method })}>{METHODS.map((m) => <option key={m} value={m}>{trx(METHOD_LABEL[m])}</option>)}</Select></Field>
        </div>
        <Field label={tr('Description (optional)')}><input className="input" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        {save.error && <Notice tone="bad">{sayError(save.error)}</Notice>}
        <button className="btn primary block xl" disabled={!paise || save.isPending}>{tr('Save expense')}</button>
      </form>
    </Sheet>
  );
}
