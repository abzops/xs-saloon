import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Copy, ExternalLink, LogOut, MessageCircle } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Locked } from '../../components/Locked';
import { useMySalons, useSalon } from '../../app/salon';
import { AppearanceControl } from '../../components/Appearance';
import { Field, Notice, Sheet, useToast, Segmented, Select } from '../../components/ui';
import { rpc, supabase } from '../../lib/supabase';
import { useView, useLang } from '../../lib/view';
import { LangSwitch } from '../../components/LangSwitch';
import { ROLE_LABEL } from '../../lib/types';
import { tr, trx, sayError } from '../../lib/tr';

export function SettingsPage() {
  useLang();
  const { salon, can, role, has } = useSalon();
  const qc = useQueryClient();
  const toast = useToast();
  const owner = can('settings.manage');
  const [f, setF] = useState({
    name: salon.name, phone: salon.phone ?? '', email: salon.email ?? '', address: salon.address ?? '', city: salon.city ?? '',
    open_time: salon.open_time.slice(0, 5), close_time: salon.close_time.slice(0, 5), slot_minutes: salon.slot_minutes,
    booking_enabled: salon.booking_enabled, booking_note: salon.booking_note ?? '', gst_enabled: salon.gst_enabled, gstin: salon.gstin ?? '',
    gst_pct: String(salon.gst_rate_bp / 100), prices_include_tax: salon.prices_include_tax, invoice_prefix: salon.invoice_prefix, upi_id: salon.upi_id ?? '',
  });
  const [view, setView] = useView();
  const mine = useMySalons();
  const [demo, setDemo] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const link = `${window.location.origin}/book/${salon.slug}`;

  const save = useMutation({
    mutationFn: async () => {
      if (f.gst_enabled && f.gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(f.gstin.toUpperCase())) throw new Error('GSTIN looks invalid');
      if (f.upi_id.trim() && !/^[A-Za-z0-9._-]{2,100}@[A-Za-z][A-Za-z0-9.]{1,63}$/.test(f.upi_id.trim())) throw new Error('UPI ID looks invalid. It should be like name@bank');
      if (f.close_time <= f.open_time) throw new Error('Closing time must be after opening time');
      const { error } = await supabase.from('salons').update({
        name: f.name.trim(), phone: f.phone || null, email: f.email || null, address: f.address || null, city: f.city || null,
        open_time: f.open_time, close_time: f.close_time, slot_minutes: Number(f.slot_minutes), booking_enabled: f.booking_enabled,
        booking_note: f.booking_note || null, upi_id: f.upi_id.trim() || null, gst_enabled: f.gst_enabled, gstin: f.gstin ? f.gstin.toUpperCase() : null,
        gst_rate_bp: Math.round(Number(f.gst_pct) * 100), prices_include_tax: f.prices_include_tax,
        invoice_prefix: f.invoice_prefix.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'INV', updated_at: new Date().toISOString(),
      }).eq('id', salon.id);
      if (error) throw error;
    },
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: ['salon'] }); toast(tr('Settings saved')); },
  });
  const copy = async () => { try { await navigator.clipboard.writeText(link); toast(tr('Booking link copied')); } catch { window.prompt(tr('Copy your booking link'), link); } };

  return (
    <div className="stack xl">
      <div className="page-head"><h1>{tr('Settings')}</h1></div>

      <section className="card stack">
        <h2>{tr('Screen style')}</h2>
        <p className="muted">{tr('Easy shows big letters and one question at a time. Full shows everything together. Each phone or computer keeps its own choice.')}</p>
        <div className="row"><Segmented label={tr('Screen style')} value={view} onChange={setView} options={[{ value: 'easy', label: tr('Easy') }, { value: 'full', label: tr('Full') }]} />
          <LangSwitch /></div>
      </section>
      <div className="card appearance-row"><h2>{tr('Appearance')}</h2><AppearanceControl /></div>

      {owner && <section className="card row" style={{ justifyContent: 'space-between' }}>
        <div><h2>{tr('Plan')}</h2><p className="muted">{tr('See your plan, pay and find past payments.')}</p></div>
        <Link className="btn" to={`/s/${salon.slug}/plan`}>{tr('Open plan')}</Link>
      </section>}

      {!has('online_booking') ? <Locked title={tr('Online booking')}>{tr('Give clients a link to choose a service, a stylist and a free time. Bookings land in your calendar.')}</Locked> :
      <section className="card stack lg">
        <h2>{tr('Online booking')}</h2>
        <p className="muted">{tr('Share this link on your Instagram bio, Google profile and WhatsApp. Clients choose services, a stylist and a free slot; the booking lands in your calendar instantly.')}</p>
        <div className="row"><output className="input link-box" aria-label={tr('Booking link')}>{link}</output>
          <button className="btn icon-btn" onClick={copy} aria-label={tr('Copy link')}><Copy size={18} /></button>
          <a className="btn icon-btn" href={link} target="_blank" rel="noopener noreferrer" aria-label={tr('Open booking page')}><ExternalLink size={18} /></a></div>
        <a className="btn wa" style={{ justifySelf: 'start' }} target="_blank" rel="noopener noreferrer"
          href={`https://wa.me/?text=${encodeURIComponent(`Book your next appointment at ${salon.name}: ${link}`)}`}><MessageCircle size={18} /> {tr('Share on WhatsApp')}</a>
        {owner && <>
          <label className="check-row" style={{ padding: 0 }}><input type="checkbox" checked={f.booking_enabled} onChange={(e) => setF({ ...f, booking_enabled: e.target.checked })} />
            <span className="grow">{tr('Accept online bookings')}</span></label>
          <Field label={tr('Note shown to clients (optional)')}><input className="input" value={f.booking_note} onChange={set('booking_note')} placeholder={tr('e.g. Come 5 minutes early')} /></Field>
        </>}
      </section>}

      {owner ? (
        <>
          <section className="card stack lg">
            <h2>{tr('Salon')}</h2>
            <Field label={tr('Name')}><textarea className="input" rows={1} style={{ minHeight: 48 }} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value.replace(/\n/g, ' ') })} /></Field>
            <Field label={tr('Address')}><textarea className="input" rows={2} value={f.address} onChange={(e) => setF({ ...f, address: e.target.value.replace(/\n/g, ' ') })} /></Field>
            <div className="grid-2">
              <Field label={tr('City')}><input className="input" value={f.city} onChange={set('city')} /></Field>
              <Field label={tr('Phone')}><input className="input" inputMode="tel" value={f.phone} onChange={set('phone')} /></Field>
            </div>
            <Field label={tr('Email')}><input className="input" type="email" value={f.email} onChange={set('email')} /></Field>
          </section>
          <section className="card stack lg">
            <h2>{tr('Hours and calendar')}</h2>
            <div className="grid-2">
              <Field label={tr('Opens')}><input className="input" type="time" value={f.open_time} onChange={set('open_time')} /></Field>
              <Field label={tr('Closes')}><input className="input" type="time" value={f.close_time} onChange={set('close_time')} /></Field>
            </div>
            <Field label={tr('Booking slots')}><Select value={f.slot_minutes} onChange={(e) => setF({ ...f, slot_minutes: Number(e.target.value) })}>
              {[10, 15, 20, 30, 60].map((m) => <option key={m} value={m}>{tr('Every {0} minutes', m)}</option>)}</Select></Field>
          </section>
          <section className="card stack lg">
            <h2>{tr('GST and bills')}</h2>
            <Field label={tr('UPI ID (optional)')} hint={tr('Shows a scan-to-pay code with the exact amount while billing')}><input className="input" value={f.upi_id} onChange={set('upi_id')} placeholder="yoursalon@bank" autoCapitalize="none" /></Field>
            <label className="check-row" style={{ padding: 0 }}><input type="checkbox" checked={f.gst_enabled} onChange={(e) => setF({ ...f, gst_enabled: e.target.checked })} />
              <span className="grow">{tr('Charge GST on bills')}</span></label>
            {f.gst_enabled && (
              <div className="grid-2">
                <Field label="GSTIN"><input className="input" value={f.gstin} onChange={set('gstin')} placeholder="32ABCDE1234F1Z5" /></Field>
                <Field label={tr('Rate for services')} hint={tr('Salon services are 5% without input credit. Products use the rate set in Inventory.')}><Select value={f.gst_pct} onChange={set('gst_pct')}>{[...new Set(['5', String(salon.gst_rate_bp / 100)])].map((r) => <option key={r} value={r}>{r}%</option>)}</Select></Field>
                <Field label={tr('Menu prices')}><Select value={f.prices_include_tax ? '1' : '0'} onChange={(e) => setF({ ...f, prices_include_tax: e.target.value === '1' })}>
                  <option value="1">{tr('Include GST')}</option><option value="0">{tr('Exclude GST (added on bill)')}</option></Select></Field>
              </div>
            )}
            <Field label={tr('Bill number prefix')} hint={tr('Next bill: {0}', `${(f.invoice_prefix || 'INV').toUpperCase()}-YYMM-${String(salon.invoice_seq + 1).padStart(4, '0')}`)}>
              <input className="input" style={{ maxWidth: 180 }} value={f.invoice_prefix} onChange={set('invoice_prefix')} /></Field>
          </section>
          {save.error && <Notice tone="bad">{sayError(save.error)}</Notice>}
          <button className="btn primary block xl" disabled={save.isPending || f.name.trim().length < 2} onClick={() => save.mutate()}>{tr('Save settings')}</button>
          <section className="card stack">
            <h2>{tr('Sample data')}</h2>
            {salon.is_demo ? <p className="muted">{tr('This salon is filled with sample data. Use it to look around, and create a separate salon for real clients and bills.')}</p> : <>
              <p className="muted">{tr('See the app full: a sample team, 60+ clients, six weeks of bills and upcoming appointments. It can\'t be removed afterwards, so load it in a separate salon and keep this one for real work.')}</p>
              <button className="btn" style={{ justifySelf: 'start' }} onClick={() => setDemo(true)}>{tr('Load sample data')}</button></>}
          </section>
        </>
      ) : <Notice tone="info">{tr('Only the salon owner can change salon settings. You are signed in as {0}.', trx(ROLE_LABEL[role]))}</Notice>}

      <section className="card stack">
        <h2>{tr('Your salons')}</h2>
        <ul className="list grouped">{(mine.data ?? []).map((s) => (
          <li key={s.salon_id}><Link className="item" to={`/s/${s.slug}`}>
            <span className="main-col"><span className="title">{s.name}</span><span className="meta"><span>{trx(ROLE_LABEL[s.role])}</span></span></span>
            {s.salon_id === salon.id && <span className="badge ok">{tr('Open now')}</span>}</Link></li>))}</ul>
        <Link className="btn" style={{ justifySelf: 'start' }} to="/setup">{tr('Add another salon')}</Link>
      </section>

      <section className="card row" style={{ justifyContent: 'space-between' }}>
        <div><h2>{tr('Account')}</h2><p className="muted" style={{ fontSize: 'var(--t-sm)' }}>XS Salon by Xelorsoft · support@xelorsoft.com</p></div>
        <button className="btn" onClick={() => supabase.auth.signOut()}><LogOut size={18} /> {tr('Sign out')}</button>
      </section>
      {demo && <DemoSheet onClose={() => setDemo(false)} />}
    </div>
  );
}

function DemoSheet({ onClose }: { onClose: () => void }) {
  useLang();
  const { salon } = useSalon();
  const qc = useQueryClient();
  const toast = useToast();
  const run = useMutation({
    mutationFn: () => rpc('seed_demo_data', { p_salon: salon.id }),
    onSuccess: async () => { await qc.invalidateQueries(); toast(tr('Sample data added')); onClose(); },
  });
  return (
    <Sheet title={tr('Load sample data')} onClose={onClose}>
      <div className="stack lg">
        <Notice tone="warn">{tr('Adds sample stylists, services, products, clients, bills and appointments to {0}. It can\'t be removed afterwards. Don\'t use it on a salon with real clients.', salon.name)}</Notice>
        {run.error && <Notice tone="bad">{sayError(run.error)}</Notice>}
        <button className="btn primary block xl" disabled={run.isPending} onClick={() => run.mutate()}>{run.isPending ? <span className="spinner" /> : tr('Add sample data')}</button>
      </div>
    </Sheet>
  );
}
