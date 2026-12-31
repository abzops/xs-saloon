import { KeyRound, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useCatalog, useSalon } from '../../app/salon';
import { Empty, Field, Loading, Notice, Sheet, initials, useToast, Select } from '../../components/ui';
import { time12 } from '../../lib/dates';
import { ROLE_LABEL, type Role, type Staff } from '../../lib/types';
import { useWords } from '../easy/words';
import { canMakeLogin, COLORS, LoginDetails, useLoginRoom, useSaveStaff, useStaffLogin, type Made, UsernameText } from './staff';
import { tr, trx, sayError } from '../../lib/tr';
import { useLang } from '../../lib/view';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const ROLE_HINT: Record<Role, string> = {
  owner: 'Everything, including settings and team',
  manager: 'Everything except settings and team',
  receptionist: 'Calendar, billing, clients and stock',
  stylist: 'Calendar and their own bookings',
};

export function TeamPage() {
  useLang();
  const { can, me } = useSalon();
  const { team, loading, error } = useCatalog();
  const [params, setParams] = useSearchParams();
  const [picked, setEditing] = useState<Partial<Staff> | null>(null);
  // Easy view links straight to one person: ?full=1&p=<id>. Used once, then it leaves the address before the
  // popup opens, or a closed popup would come back after Back (QA, 25 Dec).
  const linked = params.get('p');
  const editing = linked ? null : picked;
  useEffect(() => {
    if (!linked || loading) return;
    setEditing(team.find((s) => s.id === linked) ?? null);
    setParams((p) => { p.delete('p'); return p; }, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linked, loading]);
  const [made, setMade] = useState<Made | null>(null);
  const manage = can('staff.manage');
  if (loading) return <Loading rows={4} />;
  if (error) return <Notice tone="bad">{sayError(error)}</Notice>;
  const list = [...team].sort((a, b) => (a.status === b.status ? a.sort - b.sort : a.status === 'active' ? -1 : 1));
  return (
    <div className="stack lg">
      <div className="page-head">
        <h1>{tr('Team')}</h1>
        {manage && <button className="btn primary" onClick={() => setEditing({})} aria-label={tr('Add team member')}><Plus size={18} /> <span className="btn-text">{tr('Add member')}</span></button>}
      </div>
      <p className="muted">{tr('Stylists appear as columns in the calendar and on your booking page. Add someone and XS Salon makes their username and password. You send it to them on WhatsApp; they need no email.')}</p>
      {!list.length ? <div className="card"><Empty title={tr('No team yet')} /></div> : (
        <ul className="list card flush">
          {list.map((s) => (
            <li key={s.id}>
              <button className="item roomy" disabled={!manage} onClick={() => setEditing(s)} style={s.status !== 'active' ? { opacity: 0.55 } : undefined}>
                <span className="avatar" aria-hidden style={{ boxShadow: `inset 0 0 0 2px ${s.color}` }}>{initials(s.display_name)}</span>
                <span className="main-col">
                  <span className="title">{s.display_name}{s.id === me.id && <span className="muted"> {tr('(you)')}</span>}</span>
                  <span className="meta wrap"><span>{s.title || trx(ROLE_LABEL[s.role])}</span>{s.username && <UsernameText value={s.username} />}
                    {s.bookable && <span>{s.work_days.length === 7 ? tr('Every day') : s.work_days.map((d) => trx(DAYS[d])).join(' ')}{s.work_start && s.work_end ? ` · ${time12(s.work_start.slice(0, 5))}–${time12(s.work_end.slice(0, 5))}` : ''}</span>}
                    {s.commission_bp > 0 && (manage || can('reports.view') || s.id === me.id) && <span>{tr('{0}% commission', s.commission_bp / 100)}</span>}</span>
                </span>
                <span className="end-col">
                  <span className="badge neutral">{trx(ROLE_LABEL[s.role])}</span>
                  {s.status !== 'active' ? <span className="badge bad">{tr('Inactive')}</span> : s.user_id ? <span className="badge ok">{tr('Has login')}</span> : s.email ? <span className="badge warn">{tr('Invite pending')}</span> : null}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {editing && <StaffSheet s={editing} onClose={() => setEditing(null)} onMade={(m) => { setEditing(null); setMade(m); }} />}
      {made && <Sheet title={made.reset ? tr('New password') : tr('Login is ready')} onClose={() => setMade(null)}>
        <div className="stack lg"><p className="muted">{tr('For {0}, {1}', made.creds.name, trx(ROLE_LABEL[made.creds.role]))}</p>
          <LoginDetails made={made} preview />
          <button type="button" className="btn ghost block" onClick={() => setMade(null)}>{tr('Done')}</button></div></Sheet>}
    </div>
  );
}

function StaffSheet({ s, onClose, onMade }: { s: Partial<Staff>; onClose: () => void; onMade: (m: Made) => void }) {
  useLang();
  const w = useWords();
  const { me } = useSalon();
  const { team } = useCatalog();
  const toast = useToast();
  const [f, setF] = useState({
    display_name: s.display_name ?? '', role: s.role ?? 'stylist', title: s.title ?? '', phone: s.phone ?? '', email: s.email ?? '',
    color: s.color ?? COLORS[team.length % COLORS.length], commission: s.commission_bp ? String(s.commission_bp / 100) : '',
    pcommission: s.product_commission_bp ? String(s.product_commission_bp / 100) : '', bookable: s.bookable ?? true,
    work_days: s.work_days ?? [1, 2, 3, 4, 5, 6], work_start: s.work_start?.slice(0, 5) ?? '', work_end: s.work_end?.slice(0, 5) ?? '',
  });
  const room = useLoginRoom(true);
  const [wantsLogin, setWantsLogin] = useState(true);
  const newLogin = !s.id && f.role !== 'owner' && wantsLogin && !room.full;
  const save = useSaveStaff();
  const login = useStaffLogin();
  const submit = (status: 'active' | 'inactive') => save.mutate({ withLogin: newLogin, s: {
    id: s.id, display_name: f.display_name, role: f.role as Role, title: f.title, phone: f.phone, email: f.role === 'owner' || s.email ? f.email : null, color: f.color, status,
    commission_bp: Math.round((Number(f.commission) || 0) * 100), product_commission_bp: Math.round((Number(f.pcommission) || 0) * 100),
    bookable: f.bookable, work_days: f.work_days, work_start: f.work_start, work_end: f.work_end } }, {
    onSuccess: (r) => {
      if (r.made) return onMade(r.made);
      if (r.loginError) toast(w.savedNoLogin(r.loginError), 'bad'); else toast(tr('Team updated'));
      onClose();
    } });
  const toggle = (d: number) => setF({ ...f, work_days: f.work_days.includes(d) ? f.work_days.filter((x) => x !== d) : [...f.work_days, d].sort() });
  return (
    <Sheet title={s.id ? tr('Edit team member') : tr('Add team member')} onClose={onClose}>
      <form className="stack lg" onSubmit={(e) => { e.preventDefault(); submit('active'); }}>
        <div className="grid-2">
          <Field label={tr('Name')}><input className="input" value={f.display_name} onChange={(e) => setF({ ...f, display_name: e.target.value })} /></Field>
          <Field label={tr('Title (optional)')}><input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder={tr('Senior Stylist')} /></Field>
        </div>
        <Field label={tr('Access')} hint={trx(ROLE_HINT[f.role as Role])}>
          <Select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>
            {(Object.keys(ROLE_LABEL) as Role[]).filter((r) => r !== 'owner' || !s.username).map((r) => <option key={r} value={r}>{trx(ROLE_LABEL[r])}</option>)}</Select>
        </Field>
        <div className={s.username ? 'stack lg' : 'grid-2'}>
          <Field label={tr('WhatsApp number')} hint={newLogin ? tr('You send the login here') : undefined}><input className="input" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
          {s.username ? <Field label={tr('Username')} hint={tr('They sign in with this and their password')}><output className="input link-box"><UsernameText value={s.username} /></output></Field>
            : (f.role === 'owner' || s.email || s.user_id) && <Field label={tr('Login email')} hint={s.user_id ? tr('They sign in with this email') : tr('They sign up with this email to get access')}>
              <input className="input" type="email" disabled={!!s.user_id} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>}
        </div>
        {!s.id && f.role !== 'owner' && (room.full
          ? <Notice>{tr('Your plan includes {0} staff logins and all are in use. This person is saved without a login. You can change plan in Settings.', room.limit ?? 0)}</Notice>
          : <label className="check-row" style={{ padding: 0 }}><input type="checkbox" checked={wantsLogin} onChange={(e) => setWantsLogin(e.target.checked)} />
            <span className="grow">{tr('Make a username and password for them')}</span></label>)}
        {canMakeLogin(s) && s.id !== me.id && (
          <div className="stack">
            {login.error && <Notice tone="bad">{sayError(login.error)}</Notice>}
            <button type="button" className="btn block" disabled={login.isPending} onClick={() => login.mutate({ id: s.id!, username: s.username ?? null }, { onSuccess: onMade })}>
              <KeyRound size={18} aria-hidden /> {login.isPending ? tr('Please wait…') : s.username ? tr('Make a new password') : tr('Make a username and password')}</button>
          </div>)}
        <div className="grid-2">
          <Field label={tr('Service commission %')}><input className="input num" inputMode="decimal" value={f.commission} onChange={(e) => setF({ ...f, commission: e.target.value })} placeholder="0" /></Field>
          <Field label={tr('Product commission %')}><input className="input num" inputMode="decimal" value={f.pcommission} onChange={(e) => setF({ ...f, pcommission: e.target.value })} placeholder="0" /></Field>
        </div>
        <label className="check-row" style={{ padding: 0 }}><input type="checkbox" checked={f.bookable} onChange={(e) => setF({ ...f, bookable: e.target.checked })} />
          <span className="grow">{tr('Takes appointments (calendar column and online booking)')}</span></label>
        {f.bookable && (
          <>
            <div className="field"><span>{tr('Working days')}</span>
              <div className="chips">{DAYS.map((d, i) => <button key={d} type="button" className="chip" aria-pressed={f.work_days.includes(i)} onClick={() => toggle(i)}>{trx(d)}</button>)}</div></div>
            <div className="grid-2">
              <Field label={tr('Starts')} hint={tr('Empty = salon hours')}><input className="input" type="time" value={f.work_start} onChange={(e) => setF({ ...f, work_start: e.target.value })} /></Field>
              <Field label={tr('Ends')}><input className="input" type="time" value={f.work_end} onChange={(e) => setF({ ...f, work_end: e.target.value })} /></Field>
            </div>
          </>
        )}
        <div className="field"><span>{tr('Calendar colour')}</span>
          <div className="chips">{COLORS.map((c, i) => (
            <button key={c} type="button" aria-label={tr('Colour {0}', i + 1)} aria-pressed={f.color === c} onClick={() => setF({ ...f, color: c })}
              style={{ width: 34, height: 34, borderRadius: '50%', border: 0, cursor: 'pointer', background: c, boxShadow: f.color === c ? '0 0 0 3px var(--paper), 0 0 0 5px var(--ink)' : 'none' }} />
          ))}</div></div>
        {save.error && <Notice tone="bad">{sayError(save.error)}</Notice>}
        <button className="btn primary block xl" disabled={save.isPending || !f.display_name.trim()}>{save.isPending ? <span className="spinner" /> : newLogin ? tr('Save and make login') : tr('Save')}</button>
        {s.id && s.id !== me.id && (
          <button type="button" className={s.status === 'active' ? 'btn danger block' : 'btn block'} disabled={save.isPending}
            onClick={() => submit(s.status === 'active' ? 'inactive' : 'active')}>{s.status === 'active' ? tr('Deactivate') : tr('Reactivate')}</button>
        )}
      </form>
    </Sheet>
  );
}
