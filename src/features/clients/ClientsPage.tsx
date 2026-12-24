import { useMutation, useQuery } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useRefresh, useSalon } from '../../app/salon';
import { Collapse, Empty, Field, Loading, Notice, PushLink, Segmented, Sheet, initials, useToast, Select } from '../../components/ui';
import { todayInSalon } from '../../lib/dates';
import { formatINR } from '../../lib/money';
import { rpc, supabase } from '../../lib/supabase';
import type { Client } from '../../lib/types';
import { tr, trx, count, sayError } from '../../lib/tr';
import { useLang } from '../../lib/view';

type Filter = 'all' | 'new' | 'regular' | 'lapsed' | 'birthday';
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' }, { value: 'new', label: 'New' }, { value: 'regular', label: 'Regulars' },
  { value: 'lapsed', label: 'Not seen 60d' }, { value: 'birthday', label: 'Birthdays' },
];

export function lastSeen(iso: string | null) {
  if (!iso) return tr('No visits yet');
  const d = (Date.now() - Date.parse(iso)) / 864e5;
  if (d < 1) return tr('Today');
  if (d < 2) return tr('Yesterday');
  if (d < 30) return tr('{0} days ago', Math.floor(d));
  if (d < 365) return tr('{0} mo ago', Math.floor(d / 30));
  return tr('{0} yr ago', Math.floor(d / 365));
}

export function ClientsPage() {
  useLang();
  const { salon, can } = useSalon();
  const [params, setParams] = useSearchParams();
  const filter = (params.get('filter') as Filter) || 'all';
  const [search, setSearch] = useState('');
  const q = useDeferredValue(search.trim());
  const [adding, setAdding] = useState(false);
  const navigate = useNavigate();
  const base = `/s/${salon.slug}`;

  const clients = useQuery({
    queryKey: ['clients', salon.id, filter, q],
    queryFn: async () => {
      let query = supabase.from('clients').select('id, client_no, full_name, phone, visit_count, total_spent_paise, last_visit_at, tags, date_of_birth, created_at')
        .eq('salon_id', salon.id).neq('status', 'archived');
      if (filter === 'new') query = query.gte('created_at', new Date(Date.now() - 30 * 864e5).toISOString());
      if (filter === 'regular') query = query.gte('visit_count', 5);
      if (filter === 'lapsed') query = query.lt('last_visit_at', new Date(Date.now() - 60 * 864e5).toISOString());
      if (filter === 'birthday') query = query.not('date_of_birth', 'is', null);
      const s = q.replace(/[%,()]/g, '');
      if (s) { const digits = s.replace(/\D/g, ''); query = digits.length >= 3 ? query.ilike('phone', `%${digits}%`) : query.ilike('full_name', `%${s}%`); }
      const { data, error } = await query.order(filter === 'regular' ? 'total_spent_paise' : 'created_at', { ascending: false }).limit(300);
      if (error) throw error;
      let rows = data as Client[];
      if (filter === 'birthday') { const m = todayInSalon(salon.timezone).slice(5, 7); rows = rows.filter((r) => r.date_of_birth?.slice(5, 7) === m); }
      return rows;
    },
  });

  return (
    <div className="stack lg">
      <div className="page-head">
        <h1>{tr('Clients')}</h1>
        {can('clients.manage') && <button className="btn primary" onClick={() => setAdding(true)} aria-label={tr('Add client')}><Plus size={18} /> <span className="btn-text">{tr('Add client')}</span></button>}
      </div>
      <div className="stack">
        <div className="search"><Search size={18} />
          <input className="input" type="search" placeholder={tr('Name or phone')} value={search} onChange={(e) => setSearch(e.target.value)} aria-label={tr('Search clients')} /></div>
        <div className="scroll-x"><Segmented label={tr('Filter clients')} value={filter} options={FILTERS.map((x) => ({ ...x, label: trx(x.label) }))}
          onChange={(v) => setParams((p) => { p.set('filter', v); return p; }, { replace: true })} /></div>
      </div>
      {clients.isPending ? <Loading /> : clients.error ? <Notice tone="bad">{sayError(clients.error)}</Notice> : clients.data.length === 0 ? (
        <div className="card"><Empty title={search ? tr('No clients match') : tr('No clients here yet')}>
          {!search && filter === 'all' && <p>{tr('Clients are added when you book or bill — or add one now.')}</p>}</Empty></div>
      ) : (
        <ul className="list card flush">
          {clients.data.map((c) => (
            <li key={c.id}>
              <PushLink className="item" to={`${base}/clients/${c.id}`}>
                <span className="avatar" aria-hidden>{initials(c.full_name)}</span>
                <span className="main-col">
                  <span className="title">{c.full_name}{c.tags.includes('VIP') && <span className="tag" style={{ marginLeft: 8 }}>VIP</span>}</span>
                  <span className="meta"><span>{c.phone}</span><span>{count(c.visit_count, '{0} visit', '{0} visits')}</span></span>
                </span>
                <span className="end-col">
                  {(can('billing.create') || can('reports.view')) && <b className="num">{formatINR(c.total_spent_paise)}</b>}
                  <span className="muted" style={{ fontSize: 'var(--t-sm)' }}>{lastSeen(c.last_visit_at)}</span>
                </span>
              </PushLink>
            </li>
          ))}
        </ul>
      )}
      {clients.data?.length === 300 && <p className="muted">{tr('Showing the first 300. Search to narrow down.')}</p>}
      {adding && <Sheet title={tr('New client')} onClose={() => setAdding(false)}>
        <ClientForm onDone={(id) => { setAdding(false); if (id) navigate(`${base}/clients/${id}`); }} />
      </Sheet>}
    </div>
  );
}

export function ClientForm({ client, onDone }: { client?: Client; onDone: (id?: string) => void }) {
  useLang();
  const { salon } = useSalon();
  const refresh = useRefresh();
  const toast = useToast();
  const [f, setF] = useState({
    full_name: client?.full_name ?? '', phone: client?.phone ?? '', email: client?.email ?? '', gender: client?.gender ?? '',
    date_of_birth: client?.date_of_birth ?? '', anniversary: client?.anniversary ?? '', notes: client?.notes ?? '',
    tags: (client?.tags ?? []).join(', '), marketing_opt_in: client?.marketing_opt_in ?? true,
  });
  const [more, setMore] = useState(!!client);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const save = useMutation({
    mutationFn: () => rpc<string>('save_client', {
      p_salon: salon.id, p_client: client?.id ?? null, p_full_name: f.full_name.trim(), p_phone: f.phone, p_email: f.email || null,
      p_gender: f.gender || null, p_date_of_birth: f.date_of_birth || null, p_anniversary: f.anniversary || null, p_notes: f.notes || null,
      p_tags: f.tags.split(',').map((t) => t.trim()).filter(Boolean), p_source: 'walk_in', p_marketing_opt_in: f.marketing_opt_in,
    }),
    onSuccess: async (id) => { await refresh('clients', 'client', 'dashboard'); toast(tr('Client saved')); onDone(id); },
  });
  return (
    <form className="stack lg" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <Field label={tr('Full name')}><input className="input" value={f.full_name} onChange={set('full_name')} autoComplete="off" /></Field>
      <Field label={tr('Phone')} hint={tr('10-digit mobile; +91 is added automatically')}><input className="input" inputMode="tel" value={f.phone} onChange={set('phone')} /></Field>
      {!client && <button type="button" className="btn ghost small" style={{ justifySelf: 'start' }} onClick={() => setMore((v) => !v)}>{more ? tr('Fewer details') : tr('More details')}</button>}
      <Collapse open={more}>
        <div className="stack lg">
          <Field label={tr('Email')}><input className="input" type="email" value={f.email} onChange={set('email')} /></Field>
          <Field label={tr('Gender')}><Select value={f.gender} onChange={set('gender')}><option value="">—</option><option value="female">{tr('Female')}</option><option value="male">{tr('Male')}</option><option value="other">{tr('Other')}</option></Select></Field>
          <div className="grid-2">
            <Field label={tr('Birthday')}><input className="input" type="date" value={f.date_of_birth} onChange={set('date_of_birth')} /></Field>
            <Field label={tr('Anniversary')}><input className="input" type="date" value={f.anniversary} onChange={set('anniversary')} /></Field>
          </div>
          <Field label={tr('Tags')} hint={tr('Comma separated, e.g. VIP, Bridal')}><input className="input" value={f.tags} onChange={set('tags')} /></Field>
          <Field label={tr('Notes')}><textarea className="input" rows={3} value={f.notes} onChange={set('notes')} placeholder={tr('Hair type, colour formula, allergies…')} /></Field>
          <label className="check-row" style={{ padding: 0 }}><input type="checkbox" checked={f.marketing_opt_in} onChange={(e) => setF({ ...f, marketing_opt_in: e.target.checked })} />
            <span className="grow">{tr('Happy to receive offers on WhatsApp')}</span></label>
        </div>
      </Collapse>
      {save.error && <Notice tone="bad">{sayError(save.error)}</Notice>}
      <button className="btn primary block xl" disabled={save.isPending || !f.full_name.trim() || f.phone.replace(/\D/g, '').length < 10}>{tr('Save client')}</button>
    </form>
  );
}
