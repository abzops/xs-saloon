// Big, plain pieces for Easy view: one question on the screen at a time.
import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowLeft, Check, Search, UserPlus } from 'lucide-react';
import { useDeferredValue, useEffect, useRef, useState, type ReactNode } from 'react';
import { useCatalog, useSalon } from '../../app/salon';
import { useClientSearch, type ClientLite } from '../../components/salon';
import { Notice, initials } from '../../components/ui';
import { errorMessage } from '../../lib/errors';
import { formatINR } from '../../lib/money';
import { rpc, supabase } from '../../lib/supabase';
import { useLang } from '../../lib/view';
import { useWords } from './words';

export function Step({ n, of, title, onBack, children, foot }: { n: number; of: number; title: string; onBack: () => void; children: ReactNode; foot?: ReactNode }) {
  const w = useWords();
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => { window.scrollTo(0, 0); head.current?.focus({ preventScroll: true }); }, [n]);
  return (
    <div className={`ez${foot ? ' has-foot' : ''}`}>
      <div className="ez-top">
        <button type="button" className="btn" onClick={onBack}><ArrowLeft size={22} /> {w.back}</button>
        <span className="muted">{w.step(n, of)}</span>
      </div>
      <h1 ref={head} tabIndex={-1}>{title}</h1>
      {children}
      {foot && <div className="ez-foot">{foot}</div>}
    </div>
  );
}

/** A message that must not be missed: if it is out of sight, the page moves to it. Put it next to the button it is about. */
export function Problem({ tone = 'bad', children }: { tone?: 'bad' | 'warn'; children: ReactNode }) {
  const at = useRef<HTMLDivElement>(null);
  useEffect(() => { at.current?.scrollIntoView({ block: 'nearest' }); }, []);
  return <div ref={at} className="ez-problem"><Notice tone={tone}>{children}</Notice></div>;
}

export function LangSwitch() {
  const [lang, setLang] = useLang();
  return (
    <div className="ez-lang" role="group" aria-label="Language">
      <button type="button" aria-pressed={lang === 'en'} onClick={() => setLang('en')}>English</button>
      <button type="button" lang="ml" aria-pressed={lang === 'ml'} onClick={() => setLang('ml')}>മലയാളം</button>
    </div>
  );
}

function Person({ c, onPick }: { c: ClientLite; onPick: (c: ClientLite) => void }) {
  const w = useWords();
  return (
    <button type="button" className="ez-row" onClick={() => onPick(c)}>
      <span className="avatar" aria-hidden>{initials(c.full_name)}</span>
      <span><b>{c.full_name}</b><small className="muted"><span className="nb">{c.phone},</span> <span className="nb">{w.visits(c.visit_count)}</span></small></span>
    </button>
  );
}

/** Find a client, or add one. Picking moves straight to the next question. */
export function ClientStep({ onPick, onSkip }: { onPick: (c: ClientLite) => void; onSkip?: () => void }) {
  const { salon, can } = useSalon();
  const w = useWords();
  const [term, setTerm] = useState('');
  const q = useDeferredValue(term.trim());
  const found = useClientSearch(q);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const recent = useQuery({
    queryKey: ['clients', salon.id, 'recent'],
    queryFn: async () => {
      const { data, error } = await supabase.from('clients').select('id, full_name, phone, visit_count, tags, notes').eq('salon_id', salon.id).eq('status', 'active')
        .not('last_visit_at', 'is', null).order('last_visit_at', { ascending: false }).limit(5);
      if (error) throw error;
      return data as ClientLite[];
    },
  });
  const add = useMutation({
    mutationFn: async () => {
      const id = await rpc<string>('save_client', { p_salon: salon.id, p_client: null, p_full_name: name.trim(), p_phone: phone });
      const { data, error } = await supabase.from('clients').select('id, full_name, phone, visit_count, tags, notes').eq('id', id).single();
      if (error) throw error;
      return data as ClientLite;
    },
    onSuccess: onPick,
  });

  if (adding) {
    return (
      <form className="stack lg" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
        <label className="field"><span>{w.name}</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" autoFocus /></label>
        <label className="field"><span>{w.phone}</span><input className="input" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="off" /></label>
        {add.error && <Problem>{w.problem(errorMessage(add.error))}</Problem>}
        <button className="btn primary block ez-go" disabled={add.isPending || !name.trim() || phone.replace(/\D/g, '').length < 10}>{w.saveClient}</button>
        <button type="button" className="btn ghost block" onClick={() => setAdding(false)}>{w.back}</button>
      </form>
    );
  }
  const list = q ? found.results : recent.data ?? [];
  return (
    <div className="stack lg">
      <div className="search"><Search size={22} /><input className="input" type="search" placeholder={w.search} aria-label={w.search} value={term} onChange={(e) => setTerm(e.target.value)} /></div>
      {can('clients.manage') && <button type="button" className="btn block" onClick={() => { if (term.replace(/\D/g, '').length >= 6) setPhone(term); else setName(term); setAdding(true); }}><UserPlus size={22} /> {w.addClient}</button>}
      {!q && !!list.length && <h2>{w.recent}</h2>}
      {q && found.done && !list.length && <p className="muted">{w.noMatch}</p>}
      {!!list.length && <div className="ez-list">{list.map((c) => <Person key={c.id} c={c} onPick={onPick} />)}</div>}
      {onSkip && <button type="button" className="btn ghost block" onClick={onSkip}>{w.noName}</button>}
    </div>
  );
}

/** Tap services on and off. */
export function ServiceStep({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  const { activeServices, categories } = useCatalog();
  const w = useWords();
  const [cat, setCat] = useState('all');
  const used = categories.filter((c) => activeServices.some((s) => s.category_id === c.id));
  const list = activeServices.filter((s) => cat === 'all' || s.category_id === cat);
  return (
    <div className="stack lg">
      <p className="muted">{w.pickService}</p>
      {used.length > 1 && <div className="chips">
        <button type="button" className="chip" aria-pressed={cat === 'all'} onClick={() => setCat('all')}>{w.all}</button>
        {used.map((c) => <button key={c.id} type="button" className="chip" aria-pressed={cat === c.id} onClick={() => setCat(c.id)}>{c.name}</button>)}
      </div>}
      <div className="ez-list">{list.map((s) => {
        const on = value.includes(s.id);
        return (
          <button key={s.id} type="button" className="ez-row" aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== s.id) : [...value, s.id])}>
            <span className="ez-tick" aria-hidden>{on && <Check size={20} strokeWidth={3} />}</span>
            <span><b>{s.name}</b><small className="muted">{w.minutes(s.duration_min)}</small></span>
            <b className="num">{formatINR(s.price_paise)}</b>
          </button>);
      })}</div>
    </div>
  );
}

export function PersonStep({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const { bookable } = useCatalog();
  return (
    <div className="ez-people">{bookable.map((s) => (
      <button key={s.id} type="button" className="ez-row" aria-pressed={value === s.id} onClick={() => onChange(s.id)}>
        <span className="avatar" style={{ background: s.color, color: '#171719' }} aria-hidden>{initials(s.display_name)}</span><b>{s.display_name}</b>
      </button>))}</div>
  );
}
