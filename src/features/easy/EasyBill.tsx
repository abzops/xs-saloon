import { useMutation, useQuery } from '@tanstack/react-query';
import { Banknote, CheckCircle2, Clock, CreditCard, QrCode } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useCatalog, useRefresh, useSalon } from '../../app/salon';
import type { ClientLite } from '../../components/salon';
import { UpiQr } from '../../components/UpiQr';
import { Loading, Notice } from '../../components/ui';
import { billTotals } from '../../lib/bill';
import { errorMessage } from '../../lib/errors';
import { formatINR, parseINR } from '../../lib/money';
import { newKey, rpc, supabase } from '../../lib/supabase';
import type { Appointment } from '../../lib/types';
import { ClientStep, PersonStep, Problem, ServiceStep, Step } from './parts';
import { useWords } from './words';

type How = 'cash' | 'upi' | 'card' | 'later';

/** A bill in three questions: who, what, how they paid. */
export function EasyBill() {
  const { salon } = useSalon();
  const { activeServices, services, bookable } = useCatalog();
  const w = useWords();
  const refresh = useRefresh();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const apptId = params.get('appt'), forClient = params.get('client');
  const base = `/s/${salon.slug}`;
  const [step, setStep] = useState(1);
  const [client, setClient] = useState<ClientLite | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [staff, setStaff] = useState('');
  const [how, setHow] = useState<How | null>(null);
  const [showDiscount, setShowDiscount] = useState(false);
  const [discount, setDiscount] = useState('');
  const [key, setKey] = useState(newKey);
  const who = staff || (bookable.length === 1 ? bookable[0].id : '');

  const appt = useQuery({
    queryKey: ['appointment', salon.id, apptId], enabled: !!apptId,
    queryFn: async () => {
      const { data, error } = await supabase.from('appointments').select('*, clients(id, full_name, phone, visit_count, tags, notes), appointment_services(*)').eq('id', apptId!).single();
      if (error) throw error;
      return data as unknown as Appointment;
    },
  });
  useEffect(() => {
    const a = appt.data;
    if (!a) return;
    if (a.status === 'completed' && a.invoice_id) { navigate(`${base}/sales/${a.invoice_id}`, { replace: true }); return; }
    setClient(a.clients as ClientLite);
    setStaff(a.staff_id);
    setPicked(a.appointment_services.map((s) => s.service_id).filter(Boolean) as string[]);
    setStep(2);
  }, [appt.data, base, navigate]);
  const preset = useQuery({
    queryKey: ['client', salon.id, 'lite', forClient], enabled: !!forClient && !apptId,
    queryFn: async () => {
      const { data, error } = await supabase.from('clients').select('id, full_name, phone, visit_count, tags, notes').eq('id', forClient!).maybeSingle();
      if (error) throw error;
      return data as ClientLite | null;
    },
  });
  useEffect(() => { if (preset.data) { setClient(preset.data); setStep(2); } }, [preset.data]);

  // A booked service keeps the price it was booked at.
  const booked = new Map((appt.data?.appointment_services ?? []).map((s) => [s.service_id, s]));
  const lines = picked.map((id) => booked.get(id) ?? services.find((s) => s.id === id) ?? activeServices.find((s) => s.id === id)).filter((s) => !!s)
    .map((s) => ({ id: 'service_id' in s ? s.service_id : s.id, name: s.name, price: s.price_paise }));
  const off = discount.trim() ? parseINR(discount) : 0;
  const t = billTotals(lines.map((l) => ({ amount: l.price, rate_bp: salon.gst_rate_bp })), off ?? 0, 0, { enabled: salon.gst_enabled, included: salon.prices_include_tax });
  const badDiscount = off === null || off > t.sub;

  const save = useMutation({
    mutationFn: () => rpc<{ invoice_id: string }>('checkout', {
      p_salon: salon.id, p_client: client?.id ?? null, p_appointment: appt.data?.id ?? null,
      p_items: lines.map((l) => ({ kind: 'service', ref_id: l.id, name: l.name, staff_id: who || null, qty: 1, unit_price_paise: l.price, discount_paise: 0 })),
      p_discount_paise: t.disc, p_tip_paise: 0, p_payments: how === 'later' || !t.due ? [] : [{ method: how, amount_paise: t.due }], p_notes: null, p_idempotency_key: key,
    }),
    onSuccess: async () => { await refresh(); setStep(4); },
  });
  const again = () => {
    setClient(null); setPicked([]); setStaff(''); setHow(null); setDiscount(''); setShowDiscount(false); setKey(newKey()); save.reset(); setStep(1);
    if (apptId || forClient) navigate(`${base}/sales/new`, { replace: true });
  };

  if ((apptId && appt.isPending) || (forClient && preset.isPending && !apptId)) return <Loading rows={5} />;
  if (appt.error) return <Notice tone="bad">{w.problem(errorMessage(appt.error))}</Notice>;

  if (step === 4) return (
    <div className="ez ez-done">
      <CheckCircle2 size={72} strokeWidth={1.6} aria-hidden />
      <h1>{w.saved}</h1>
      <p className="ez-amount num">{formatINR(t.due)}</p>
      {how === 'later' && <p className="muted">{w.savedDue(formatINR(t.due))}</p>}
      <Link className="btn primary block ez-go" to={`${base}/sales/${save.data?.invoice_id}?new=1`}>{w.sendBill}</Link>
      <button type="button" className="btn block ez-go" onClick={again}>{w.another}</button>
      <Link className="btn ghost block" to={base}>{w.home}</Link>
    </div>
  );
  if (step === 1) return (
    <Step n={1} of={3} title={w.whoBill} onBack={() => navigate(base)}>
      <ClientStep onPick={(c) => { setClient(c); setStep(2); }} onSkip={() => { setClient(null); setStep(2); }} />
    </Step>
  );
  if (step === 2) {
    const ready = lines.length > 0 && (!!who || !bookable.length);
    return (
      <Step n={2} of={3} title={w.whatBill} onBack={() => setStep(1)} foot={
        <button type="button" className="btn primary block ez-go" disabled={!ready} onClick={() => setStep(3)}>
          {lines.length && !ready ? w.pickPerson : <>{w.next}{lines.length > 0 && <span className="num">{formatINR(t.due)}</span>}</>}</button>}>
        {client && <p className="ez-for"><b>{client.full_name}</b></p>}
        <ServiceStep value={picked} onChange={setPicked} />
        {bookable.length > 1 && lines.length > 0 && <><h2>{w.didBy}</h2><PersonStep value={who} onChange={setStaff} /></>}
      </Step>
    );
  }
  const options: [How, string, typeof Banknote][] = [['cash', w.cash, Banknote], ['upi', w.upi, QrCode], ['card', w.card, CreditCard], ['later', w.later, Clock]];
  return (
    <Step n={3} of={3} title={w.pay} onBack={() => setStep(2)} foot={<div className="stack">
      {how === 'later' && !client && <Problem tone="warn">{w.laterNeeds}</Problem>}
      {save.error && <Problem>{w.problem(errorMessage(save.error))}</Problem>}
      <button type="button" className="btn primary block ez-go" disabled={!how || badDiscount || save.isPending || (how === 'later' && !client)} onClick={() => save.mutate()}>
        {save.isPending ? <span className="spinner" /> : w.saveBill}</button></div>}>
      <div className="card stack">
        {lines.map((l) => <div key={l.id} className="total-line"><span>{l.name}</span><span className="num">{formatINR(l.price)}</span></div>)}
        {t.disc > 0 && <div className="total-line"><span>{w.discountLine}</span><span className="num">−{formatINR(t.disc)}</span></div>}
        {t.byRate.map((r) => <div key={r.rate_bp} className="total-line muted"><span>GST {r.rate_bp / 100}%{salon.prices_include_tax ? ` (${w.included})` : ''}</span><span className="num">{formatINR(r.tax)}</span></div>)}
        <div className="total-line ez-total"><span>{w.total}</span><span className="num">{formatINR(t.due)}</span></div>
      </div>
      <div className="ez-people" role="group" aria-label={w.pay}>{options.map(([k, label, Icon]) => (
        <button key={k} type="button" className="ez-row" aria-pressed={how === k} onClick={() => setHow(k)}><span className="avatar" aria-hidden><Icon size={24} /></span><b>{label}</b></button>))}</div>
      {how === 'upi' && salon.upi_id && t.due > 0 && !badDiscount && <UpiQr vpa={salon.upi_id} name={salon.name} paise={t.due} note={`${salon.name} bill`} />}
      {showDiscount ? <label className="field"><span>{w.discountAmount}</span><input className="input num" inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} aria-invalid={badDiscount} autoFocus /></label>
        : <button type="button" className="btn ghost block" onClick={() => setShowDiscount(true)}>{w.discount}</button>}
      <Link className="btn ghost block" to={`${base}/sales/new?full=1${apptId ? `&appt=${apptId}` : client ? `&client=${client.id}` : ''}`}>{w.options}</Link>
    </Step>
  );
}
