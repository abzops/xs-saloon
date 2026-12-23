import { ArrowLeft, ChevronRight, KeyRound, UserPlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useCatalog, useSalon } from '../../app/salon';
import { Loading, Notice, initials } from '../../components/ui';
import { errorMessage } from '../../lib/errors';
import type { Role, Staff } from '../../lib/types';
import { canMakeLogin, COLORS, LoginDetails, Username, useLoginRoom, useSaveStaff, useStaffLogin, type Made } from '../team/staff';
import { Problem, Step } from './parts';
import { useWords } from './words';

type At = { on: 'list' } | { on: 'add' } | { on: 'person'; id: string; problem?: string } | { on: 'login'; made: Made };

/** The team as big rows. Add someone in three questions, then send their login on WhatsApp. */
export function EasyTeam() {
  const { can, me } = useSalon();
  const { team, loading, error } = useCatalog();
  const w = useWords();
  const [at, setAt] = useState<At>({ on: 'list' });
  const list = () => setAt({ on: 'list' });
  useEffect(() => { window.scrollTo(0, 0); }, [at]); // a new screen starts at its heading
  if (loading) return <Loading rows={5} />;
  if (error) return <Notice tone="bad">{w.problem(errorMessage(error))}</Notice>;
  if (at.on === 'add') return <AddStaff onBack={list} onMade={(made) => setAt({ on: 'login', made })} onSaved={(id, problem) => (problem ? setAt({ on: 'person', id, problem }) : list())} />;
  if (at.on === 'login') return (
    <div className="ez ez-quiet">
      <h1>{at.made.reset ? w.passwordReady : w.loginReady}</h1>
      <p className="muted">{at.made.creds.name}</p>
      <LoginDetails made={at.made} />
      <button type="button" className="btn block ez-go" onClick={list}>{w.done}</button>
    </div>);
  const open = at.on === 'person' ? team.find((s) => s.id === at.id) : undefined;
  if (at.on === 'person' && open) return <Person s={open} problem={at.problem} onBack={list} onMade={(made) => setAt({ on: 'login', made })} />;
  const manage = can('staff.manage');
  const people = [...team].sort((a, b) => (a.status === b.status ? a.sort - b.sort : a.status === 'active' ? -1 : 1));
  return (
    <div className="ez">
      <h1>{w.team}</h1>
      {manage && <button type="button" className="btn primary block ez-go" onClick={() => setAt({ on: 'add' })}><UserPlus size={24} /> {w.addStaff}</button>}
      <div className="ez-list">{people.map((s) => (
        <button key={s.id} type="button" className="ez-row" disabled={!manage} style={s.status !== 'active' ? { opacity: 0.6 } : undefined} onClick={() => setAt({ on: 'person', id: s.id })}>
          <span className="avatar" style={{ background: s.color, color: '#171719' }} aria-hidden>{initials(s.display_name)}</span>
          <span><b>{s.display_name}{s.id === me.id && ` (${w.you})`}</b><small className="muted">{s.status !== 'active' ? w.isOff : s.user_id ? w.hasLogin : s.email ? w.waitingEmail : w.noLogin}</small></span>
          {manage && <ChevronRight size={24} aria-hidden />}
        </button>))}</div>
    </div>
  );
}

const ROLES = ['stylist', 'receptionist', 'manager'] as const;
function useRoleWords(): Record<Role, [string, string]> {
  const w = useWords();
  return { stylist: [w.roleStylist, w.roleStylistSub], receptionist: [w.roleReceptionist, w.roleReceptionistSub], manager: [w.roleManager, w.roleManagerSub], owner: [w.roleOwner, ''] };
}

function AddStaff({ onBack, onMade, onSaved }: { onBack: () => void; onMade: (m: Made) => void; onSaved: (id: string, problem?: string) => void }) {
  const { team } = useCatalog();
  const w = useWords();
  const roles = useRoleWords();
  const room = useLoginRoom(true);
  const save = useSaveStaff();
  const [n, setN] = useState(1);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<Role>('stylist');
  const go = (withLogin: boolean) => save.mutate({ withLogin, s: { display_name: name, phone, role, color: COLORS[team.length % COLORS.length], bookable: role === 'stylist' } }, {
    onSuccess: (r) => (r.made ? onMade(r.made) : onSaved(r.id, r.loginError)) });
  if (n === 1) return (
    <Step n={1} of={3} title={w.staffName} onBack={onBack}>
      <form className="stack lg" onSubmit={(e) => { e.preventDefault(); if (name.trim()) setN(2); }}>
        <input className="input" aria-label={w.name} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" autoFocus />
        <button className="btn primary block ez-go" disabled={!name.trim()}>{w.next}</button>
      </form>
    </Step>);
  if (n === 2) return (
    <Step n={2} of={3} title={w.staffPhone} onBack={() => setN(1)}>
      <form className="stack lg" onSubmit={(e) => { e.preventDefault(); setN(3); }}>
        <p className="muted">{w.staffPhoneWhy}</p>
        <input className="input" aria-label={w.phone} inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="off" autoFocus />
        <button className="btn primary block ez-go" disabled={phone.replace(/\D/g, '').length < 10}>{w.next}</button>
        <button type="button" className="btn ghost block" onClick={() => { setPhone(''); setN(3); }}>{w.noPhone}</button>
      </form>
    </Step>);
  return (
    <Step n={3} of={3} title={w.staffRole} onBack={() => setN(2)} foot={<div className="stack">
      {save.error && <Problem>{w.problem(errorMessage(save.error))}</Problem>}
      {!room.full && <button type="button" className="btn primary block ez-go" disabled={save.isPending} onClick={() => go(true)}>{save.isPending ? w.wait : w.saveLogin}</button>}
      <button type="button" className={`btn block ${room.full ? 'primary ez-go' : 'ghost'}`} disabled={save.isPending} onClick={() => go(false)}>{w.saveNoLogin}</button>
    </div>}>
      <div className="ez-list">{ROLES.map((r) => (
        <button key={r} type="button" className="ez-row" aria-pressed={role === r} onClick={() => setRole(r)}><span><b>{roles[r][0]}</b><small className="muted">{roles[r][1]}</small></span></button>))}</div>
      {room.full && <Notice>{w.loginsFull(room.limit!)}</Notice>}
    </Step>);
}

function Person({ s, problem, onBack, onMade }: { s: Staff; problem?: string; onBack: () => void; onMade: (m: Made) => void }) {
  const { salon, me } = useSalon();
  const w = useWords();
  const roles = useRoleWords();
  const login = useStaffLogin();
  const save = useSaveStaff();
  const [asking, setAsking] = useState(false);
  useEffect(() => { window.scrollTo(0, 0); }, [asking]);
  const off = s.status !== 'active';
  const mine = s.id === me.id;
  const setStatus = (status: Staff['status']) => save.mutate({ s: { ...s, status } }, { onSuccess: onBack });
  return (
    <div className={asking ? 'ez ez-quiet' : 'ez'}>
      <div className="ez-top"><button type="button" className="btn" onClick={onBack}><ArrowLeft size={22} /> {w.back}</button></div>
      <h1>{s.display_name}</h1>
      <p className="muted">{[roles[s.role][0], s.phone].filter(Boolean).join(', ')}</p>
      {s.username && <dl className="cred"><div><dt>{w.username}</dt><dd><Username value={s.username} /></dd></div></dl>}
      {problem && !login.isPending && !login.error && <Problem>{w.savedNoLogin(problem)}</Problem>}
      {(login.error || save.error) && <Problem>{w.problem(errorMessage(login.error ?? save.error))}</Problem>}
      {asking ? (
        <div className="stack">
          <Notice tone="warn">{w.turnOffAsk(s.display_name)}</Notice>
          <button type="button" className="btn danger block" disabled={save.isPending} onClick={() => setStatus('inactive')}>{w.yesOff}</button>
          <button type="button" className="btn block" onClick={() => setAsking(false)}>{w.no}</button>
        </div>
      ) : (
        <div className="stack">
          {canMakeLogin(s) && !mine && <button type="button" className="btn primary block ez-go" disabled={login.isPending} onClick={() => login.mutate(s, { onSuccess: onMade })}>
            <KeyRound size={22} aria-hidden /> {login.isPending ? w.wait : s.username ? w.newPassword : w.makeLogin}</button>}
          {s.user_id && !s.username && !mine && <p className="muted">{w.ownEmail}</p>}
          <Link className="btn block" to={`/s/${salon.slug}/team?full=1&p=${s.id}`}>{w.staffMore}</Link>
          {off ? <button type="button" className="btn block" disabled={save.isPending} onClick={() => setStatus('active')}>{w.turnOn}</button>
            : !mine && <button type="button" className="btn ghost block" onClick={() => setAsking(true)}>{w.turnOff}</button>}
        </div>)}
    </div>
  );
}
