import { useQuery } from '@tanstack/react-query';
import { CalendarPlus, Pencil, Phone, ReceiptIndianRupee } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useCatalog, useSalon } from '../../app/salon';
import { WhatsAppButton, type ClientLite } from '../../components/salon';
import { BackLink, Empty, Loading, Notice, PushLink, Segmented, Sheet, StatusBadge, initials } from '../../components/ui';
import { dateOf, formatDate, formatDateTime, todayInSalon, whenLine } from '../../lib/dates';
import { formatINR } from '../../lib/money';
import { supabase } from '../../lib/supabase';
import { SOURCE_LABEL, type Client } from '../../lib/types';
import { AppointmentSheet } from '../calendar/CalendarPage';
import { ClientForm, lastSeen } from './ClientsPage';
import { tr, trx, sayError } from '../../lib/tr';
import { useLang } from '../../lib/view';

export function ClientDetail() {
  useLang();
  const { clientId = '' } = useParams();
  const { salon, can } = useSalon();
  const { staffName } = useCatalog();
  const [tab, setTab] = useState<'visits' | 'bills'>('visits');
  const [editing, setEditing] = useState(false);
  const [booking, setBooking] = useState(false);
  const base = `/s/${salon.slug}`;
  const tz = salon.timezone;

  const c = useQuery({
    queryKey: ['client', salon.id, clientId],
    queryFn: async () => {
      const { data, error } = await supabase.from('clients').select('*').eq('id', clientId).maybeSingle();
      if (error) throw error;
      return data as Client | null;
    },
  });
  const appts = useQuery({
    queryKey: ['appointments', salon.id, 'client', clientId],
    queryFn: async () => {
      const { data, error } = await supabase.from('appointments').select('id, start_at, status, staff_id, source, appointment_services(name)')
        .eq('client_id', clientId).order('start_at', { ascending: false }).limit(100);
      if (error) throw error;
      return data as { id: string; start_at: string; status: string; staff_id: string; source: string; appointment_services: { name: string }[] }[];
    },
  });
  const money = can('billing.create') || can('reports.view');
  const bills = useQuery({
    enabled: money,
    queryKey: ['invoices', salon.id, 'client', clientId],
    queryFn: async () => {
      const { data, error } = await supabase.from('invoices').select('id, invoice_no, created_at, status, total_paise, tip_paise, paid_paise, invoice_items(name)')
        .eq('client_id', clientId).order('created_at', { ascending: false }).limit(100);
      if (error) throw error;
      return data as { id: string; invoice_no: string; created_at: string; status: string; total_paise: number; tip_paise: number; paid_paise: number; invoice_items: { name: string }[] }[];
    },
  });

  if (c.isPending) return <Loading rows={4} />;
  if (c.error) return <Notice tone="bad">{sayError(c.error)}</Notice>;
  const d = c.data;
  if (!d) return <Empty title={tr('Client not found')} />;
  const upcoming = (appts.data ?? []).filter((a) => Date.parse(a.start_at) > Date.now() && ['booked', 'confirmed'].includes(a.status));
  const due = (bills.data ?? []).filter((b) => ['partial', 'unpaid'].includes(b.status)).reduce((a, b) => a + b.total_paise + b.tip_paise - b.paid_paise, 0);
  const favourites = Object.entries((bills.data ?? []).filter((b) => b.status !== 'void').flatMap((b) => b.invoice_items.map((i) => i.name))
    .reduce<Record<string, number>>((a, n) => ((a[n] = (a[n] ?? 0) + 1), a), {})).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const isBirthdayMonth = d.date_of_birth?.slice(5, 7) === todayInSalon(tz).slice(5, 7);
  const waKind = due > 0 ? 'dues' : isBirthdayMonth ? 'birthday' : d.last_visit_at && Date.now() - Date.parse(d.last_visit_at) > 45 * 864e5 ? 'rebook' : 'hello';

  return (
    <div className="stack xl">
      <BackLink className="btn ghost small" to={`${base}/clients`} style={{ justifySelf: 'start' }}>← {tr('Clients')}</BackLink>
      <div className="detail-head">
        <span className="avatar" aria-hidden>{initials(d.full_name)}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1>{d.full_name}</h1>
          <p className="muted"><span className="nb">{d.phone}</span> · <span className="nb">{tr('Client #{0}', d.client_no)}</span> · <span className="nb">{trx(SOURCE_LABEL[d.source] ?? d.source)}</span></p>
          {d.tags.length > 0 && <div className="row" style={{ marginTop: 6 }}>{d.tags.map((t) => <span key={t} className="tag">{t}</span>)}</div>}
        </div>
      </div>
      <div className="row">
        {can('calendar.manage') && <button className="btn primary" onClick={() => setBooking(true)}><CalendarPlus size={18} /> {tr('Book')}</button>}
        {can('billing.create') && <Link className="btn" to={`${base}/sales/new?client=${d.id}`}><ReceiptIndianRupee size={18} /> {tr('New bill')}</Link>}
        <a className="btn" href={`tel:${d.phone}`}><Phone size={18} /> {tr('Call')}</a>
        <WhatsAppButton phone={d.phone} kind={waKind} small={false} facts={{ name: d.full_name, amountPaise: due }} />
        {can('clients.manage') && <button className="btn" onClick={() => setEditing(true)}><Pencil size={18} /> {tr('Edit')}</button>}
      </div>

      <div className="tiles">
        <div className="tile"><span className="label">{tr('Visits')}</span><span className="value num">{d.visit_count}</span><span className="sub">{tr('Last: {0}', lastSeen(d.last_visit_at))}</span></div>
        {money && <div className="tile"><span className="label">{tr('Lifetime spend')}</span><span className="value num">{formatINR(d.total_spent_paise)}</span>
          <span className="sub">{tr('Avg {0}', formatINR(d.visit_count ? Math.round(d.total_spent_paise / d.visit_count) : 0))}</span></div>}
        <div className="tile"><span className="label">{tr('Upcoming')}</span><span className="value num">{upcoming.length}</span>
          <span className="sub">{upcoming[0] ? formatDateTime(upcoming[upcoming.length - 1].start_at, tz) : tr('None booked')}</span></div>
        {money && <div className="tile"><span className="label">{tr('Balance due')}</span><span className={`value num ${due > 0 ? 'amount-due' : ''}`}>{formatINR(due)}</span>
          <span className="sub">{tr('Since {0}', formatDate(d.created_at.slice(0, 10)))}</span></div>}
      </div>

      {(d.notes || favourites.length > 0 || d.date_of_birth) && (
        <section className="card">
          <dl className="kv">
            {d.date_of_birth && <><dt>{tr('Birthday')}</dt><dd>{formatDate(d.date_of_birth)}</dd></>}
            {d.anniversary && <><dt>{tr('Anniversary')}</dt><dd>{formatDate(d.anniversary)}</dd></>}
            {favourites.length > 0 && <><dt>{tr('Favourites')}</dt><dd>{favourites.map(([n, k]) => `${n} ×${k}`).join(' · ')}</dd></>}
            {d.notes && <><dt>{tr('Notes')}</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{d.notes}</dd></>}
          </dl>
        </section>
      )}

      <section className="stack">
        {money && <Segmented label={tr('History')} value={tab} onChange={setTab} options={[{ value: 'visits', label: tr('Appointments') }, { value: 'bills', label: tr('Bills') }]} />}
        {tab === 'visits' ? (appts.isPending ? <Loading rows={3} /> : !appts.data?.length ? <div className="card"><Empty title={tr('No appointments yet')} /></div> : (
          <ul className="list card flush">{appts.data.map((a) => (
            <li key={a.id}><PushLink className="item" to={`${base}/calendar?d=${dateOf(a.start_at, tz)}&a=${a.id}`}>
              <span className="main-col"><span className="title">{a.appointment_services.map((x) => x.name).join(', ')}</span>
                <span className="meta"><span>{whenLine(a.start_at, tz)}</span><span>{staffName(a.staff_id)}</span></span></span>
              <span className="end-col"><StatusBadge status={a.status} /></span></PushLink></li>
          ))}</ul>
        )) : (bills.isPending ? <Loading rows={3} /> : !bills.data?.length ? <div className="card"><Empty title={tr('No bills yet')} /></div> : (
          <ul className="list card flush">{bills.data.map((b) => (
            <li key={b.id}><PushLink className="item" to={`${base}/sales/${b.id}`}>
              <span className="main-col"><span className="title">{b.invoice_items.map((x) => x.name).join(', ')}</span>
                <span className="meta"><span className="num nb">{b.invoice_no}</span><span>{whenLine(b.created_at, tz)}</span></span></span>
              <span className="end-col"><b className="num">{formatINR(b.total_paise + b.tip_paise)}</b><StatusBadge status={b.status} /></span></PushLink></li>
          ))}</ul>
        ))}
      </section>

      {editing && <Sheet title={tr('Edit client')} onClose={() => setEditing(false)}><ClientForm client={d} onDone={() => setEditing(false)} /></Sheet>}
      {booking && <AppointmentSheet init={{ client: d as ClientLite }} onClose={() => setBooking(false)} onSaved={() => setBooking(false)} />}
    </div>
  );
}
