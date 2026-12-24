import { useMutation, useQuery } from '@tanstack/react-query';
import { CheckCircle2, MessageCircle, Plus, Printer, Share2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { useCatalog, useRefresh, useSalon } from '../../app/salon';
import { ReasonSheet, waLink } from '../../components/salon';
import { UpiQr } from '../../components/UpiQr';
import { BackLink, Empty, Field, Loading, Notice, Sheet, StatusBadge, useToast } from '../../components/ui';
import { dateOf, formatDateTime, formatDay, formatTime } from '../../lib/dates';
import { useText } from '../easy/text';
import { errorMessage } from '../../lib/errors';
import { formatINR, paiseToInput, parseINR } from '../../lib/money';
import { rpc, supabase } from '../../lib/supabase';
import { METHODS, type Method } from '../../lib/types';

type Inv = {
  id: string; invoice_no: string; created_at: string; status: string; subtotal_paise: number; discount_paise: number; taxable_paise: number;
  tax_paise: number; total_paise: number; tip_paise: number; paid_paise: number; gst_rate_bp: number; notes: string | null; void_reason: string | null;
  client_id: string | null;
  clients: { full_name: string; phone: string; client_no: number } | null;
  invoice_items: { id: string; kind: string; name: string; qty: number; total_paise: number; staff_id: string | null; sort: number; gst_rate_bp: number; taxable_paise: number; tax_paise: number }[];
  payments: { id: string; method: Method; amount_paise: number; status: string; created_at: string }[];
};

export function InvoicePage() {
  const { invoiceId = '' } = useParams();
  const [params] = useSearchParams();
  const fresh = params.get('new') === '1';
  const { salon, can } = useSalon();
  const { staffName } = useCatalog();
  const { t, of, both, w } = useText();
  const refresh = useRefresh();
  const toast = useToast();
  const [voiding, setVoiding] = useState(false);
  const [collect, setCollect] = useState(false);
  const base = `/s/${salon.slug}`;
  const inv = useQuery({
    queryKey: ['invoices', salon.id, 'one', invoiceId],
    queryFn: async () => {
      const { data, error } = await supabase.from('invoices').select('*, clients(full_name, phone, client_no), invoice_items(*), payments(*)').eq('id', invoiceId).maybeSingle();
      if (error) throw error;
      return data as unknown as Inv | null;
    },
  });

  if (inv.isPending) return <Loading rows={4} />;
  if (inv.error) return <Notice tone="bad">{w.problem(errorMessage(inv.error))}</Notice>;
  const d = inv.data;
  if (!d) return <Empty title={t('billNotFound')} />;
  const english = w.locale === 'en-IN';
  // On the screen the date follows the language; on paper it stays in English.
  const stamp = (iso: string) => (english ? formatDateTime(iso, salon.timezone).replace(/\s(?=[ap]m$)/i, '\u00a0') : <><span className="screen-only">{formatDay(dateOf(iso, salon.timezone), { day: 'numeric', month: 'short', year: 'numeric' }, w.locale)}, <span className="nb">{formatTime(iso, salon.timezone)}</span></span><span className="print-only">{formatDateTime(iso, salon.timezone)}</span></>);
  const items = [...d.invoice_items].sort((a, b) => a.sort - b.sort);
  // GST grouped by rate; bills made before per-line GST fall back to the bill's own rate.
  const taxRows = Object.values(items.filter((i) => i.tax_paise > 0).reduce<Record<number, { rate: number; taxable: number; tax: number }>>((a, i) => {
    const r = (a[i.gst_rate_bp] ??= { rate: i.gst_rate_bp, taxable: 0, tax: 0 });
    r.taxable += i.taxable_paise; r.tax += i.tax_paise;
    return a;
  }, {}));
  if (!taxRows.length && d.tax_paise > 0) taxRows.push({ rate: d.gst_rate_bp, taxable: d.taxable_paise, tax: d.tax_paise });
  const grand = d.total_paise + d.tip_paise;
  const due = grand - d.paid_paise;
  const text = [
    `${salon.name} — Bill ${d.invoice_no}`,
    ...items.map((i) => `• ${i.name}${Number(i.qty) > 1 ? ` ×${Number(i.qty)}` : ''}: ${formatINR(i.total_paise)}`),
    d.discount_paise > 0 ? `Discount: −${formatINR(d.discount_paise)}` : '',
    `Total: ${formatINR(grand)}`,
    due > 0 && d.status !== 'void' ? `Balance due: ${formatINR(due)}` : 'Paid. Thank you!',
  ].filter(Boolean).join('\n');

  async function share() {
    try {
      if (navigator.share) await navigator.share({ title: `Bill ${d!.invoice_no}`, text });
      else { await navigator.clipboard.writeText(text); toast(t('copied')); }
    } catch { /* cancelled */ }
  }

  return (
    <div className="stack lg">
      <BackLink className="btn ghost small" to={`${base}/sales`} style={{ justifySelf: 'start' }}>← {t('backToSales')}</BackLink>
      {fresh && <Notice tone="ok"><b>{t('billSaved')}</b> <span className="nb">{d.invoice_no}</span></Notice>}
      <div className="page-head">
        <h1 className="num nb bill-no">{d.invoice_no}</h1>
        <StatusBadge status={d.status} label={of('s', d.status)} />
      </div>

      <div className="two-col">
        <section className="card receipt">
          <div className="r-head">
            <div><h2>{salon.name}</h2>
              <p className="muted" style={{ fontSize: 'var(--t-sm)' }}>{[salon.address, salon.city].filter(Boolean).join(', ')}{salon.phone ? ` · ${salon.phone}` : ''}</p>
              {salon.gst_enabled && salon.gstin && <p className="muted" style={{ fontSize: 'var(--t-sm)' }}>GSTIN {salon.gstin}</p>}</div>
            <div style={{ textAlign: 'right' }}><b>{both(d.gst_rate_bp > 0 ? 'taxInvoice' : 'bill')}</b>
              <p className="muted" style={{ fontSize: 'var(--t-sm)' }}>{stamp(d.created_at)}</p></div>
          </div>
          <p style={{ fontSize: 'var(--t-sm)' }}>{d.clients ? <>{both('billedTo')} <b>{d.clients.full_name}</b> · {d.clients.phone}</> : both('walkIn')}</p>
          <table><tbody>
            {items.map((i) => (
              <tr key={i.id}><td>{i.name}{Number(i.qty) > 1 ? ` × ${Number(i.qty)}` : ''}<div className="muted" style={{ fontSize: 'var(--t-xs)' }}>{staffName(i.staff_id)}</div></td>
                <td className="r num">{formatINR(i.total_paise)}</td></tr>
            ))}
          </tbody></table>
          <div className="stack" style={{ gap: 4 }}>
            <div className="total-line"><span className="muted">{both('subtotal')}</span><span className="num">{formatINR(d.subtotal_paise)}</span></div>
            {d.discount_paise > 0 && <div className="total-line"><span className="muted">{both('discount')}</span><span className="num">−{formatINR(d.discount_paise)}</span></div>}
            {taxRows.map((r) => <div key={r.rate} className="tax-rows">
              <div className="total-line"><span className="muted">{taxRows.length > 1 ? both('taxableAt', r.rate / 100) : both('taxable')}</span><span className="num">{formatINR(r.taxable)}</span></div>
              <div className="total-line"><span className="muted">CGST {r.rate / 200}%</span><span className="num">{formatINR(Math.floor(r.tax / 2))}</span></div>
              <div className="total-line"><span className="muted">SGST {r.rate / 200}%</span><span className="num">{formatINR(r.tax - Math.floor(r.tax / 2))}</span></div>
            </div>)}
            {d.tip_paise > 0 && <div className="total-line"><span className="muted">{both('tip')}</span><span className="num">{formatINR(d.tip_paise)}</span></div>}
            <div className="total-line big"><span>{both('total')}</span><span className="num">{formatINR(grand)}</span></div>
            {d.payments.filter((p) => p.status === 'ok').map((p) => (
              <div key={p.id} className="total-line"><span className="muted">{both(`m_${p.method}`)} · {stamp(p.created_at)}</span><span className="num">{formatINR(p.amount_paise)}</span></div>
            ))}
            {due > 0 && d.status !== 'void' && <div className="total-line"><span className="amount-due">{both('due')}</span><span className="amount-due num">{formatINR(due)}</span></div>}
          </div>
          {d.notes && <p className="muted">{both('note', d.notes)}</p>}
          {d.status === 'void' && <Notice tone="bad">{both('voided', d.void_reason ?? '')}</Notice>}
          <p className="muted" style={{ textAlign: 'center', fontSize: 'var(--t-xs)' }}>{both('thanks')}</p>
        </section>

        <div className="stack no-print">
          {due > 0 && d.status !== 'void' && can('billing.create') && (
            <button className="btn primary block xl" onClick={() => setCollect(true)}><CheckCircle2 size={18} /> {t('collect', formatINR(due))}</button>
          )}
          {d.clients?.phone && (
            <a className="btn block wa" href={waLink(d.clients.phone, `Hi ${d.clients.full_name.split(' ')[0]}, thank you for visiting ${salon.name}!\n\n${text}`)} target="_blank" rel="noopener noreferrer">
              <MessageCircle size={18} /> {t('sendWa')}</a>
          )}
          <div className="row">
            <button className="btn" onClick={() => window.print()}><Printer size={18} /> {t('print')}</button>
            <button className="btn" onClick={share}><Share2 size={18} /> {t('share')}</button>
            {d.client_id && <Link className="btn" to={`${base}/clients/${d.client_id}`}>{t('profile')}</Link>}
          </div>
          {fresh && <Link className="btn block" to={`${base}/sales/new`}><Plus size={18} /> {t('newBill')}</Link>}
          {d.status !== 'void' && can('billing.void') && <button className="btn danger small" style={{ justifySelf: 'start' }} onClick={() => setVoiding(true)}>{t('voidBill')}</button>}
        </div>
      </div>

      {voiding && <ReasonSheet title={t('voidBill')} confirmLabel={t('voidBill')}
        warning={t('voidWarn')}
        onClose={() => setVoiding(false)}
        onConfirm={(reason) => rpc('void_invoice', { p_salon: salon.id, p_invoice: d.id, p_reason: reason }).then(() => refresh()).then(() => toast(t('billVoided')))} />}
      {collect && <CollectSheet invoiceId={d.id} due={due} onClose={() => setCollect(false)} />}
    </div>
  );
}

function CollectSheet({ invoiceId, due, onClose }: { invoiceId: string; due: number; onClose: () => void }) {
  const { salon } = useSalon();
  const refresh = useRefresh();
  const toast = useToast();
  const { t, of, w } = useText();
  const [method, setMethod] = useState<Method>('upi');
  const [amount, setAmount] = useState(paiseToInput(due));
  const paise = parseINR(amount);
  const run = useMutation({
    mutationFn: () => rpc('add_payment', { p_salon: salon.id, p_invoice: invoiceId, p_method: method, p_amount_paise: paise }),
    onSuccess: async () => { await refresh(); toast(t('recorded')); onClose(); },
  });
  return (
    <Sheet title={t('collectTitle')} onClose={onClose}>
      <form className="stack lg" onSubmit={(e) => { e.preventDefault(); run.mutate(); }}>
        <div className="grid-2">
          <Field label={t('method')}><select className="input" value={method} onChange={(e) => setMethod(e.target.value as Method)}>
            {METHODS.map((m) => <option key={m} value={m}>{of('m', m)}</option>)}</select></Field>
          <Field label={t('amount')} error={amount && !paise ? t('badAmount') : null}><input className="input num" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        </div>
        {salon.upi_id && method === 'upi' && paise && paise <= due && <UpiQr vpa={salon.upi_id} name={salon.name} paise={paise} note={`${salon.name} bill`} />}
        {run.error && <Notice tone="bad">{w.problem(errorMessage(run.error))}</Notice>}
        <button className="btn primary block xl" disabled={!paise || paise > due || run.isPending}>{t('record')}</button>
      </form>
    </Sheet>
  );
}
