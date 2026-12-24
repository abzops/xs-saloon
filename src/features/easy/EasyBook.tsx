import { useMutation, useQuery } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useCatalog, useRefresh, useSalon } from '../../app/salon';
import type { ClientLite } from '../../components/salon';
import { Loading, Notice } from '../../components/ui';
import { addDays, dayOfWeek, formatDay, minutesOfDay, time12, todayInSalon, zoned } from '../../lib/dates';
import { errorMessage } from '../../lib/errors';
import { formatINR } from '../../lib/money';
import { freeTimes } from '../../lib/slots';
import { rpc, supabase } from '../../lib/supabase';
import { ClientStep, PersonStep, Problem, ServiceStep, Step } from './parts';
import { useWords } from './words';

const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** A booking in four questions: who, what, with whom, when. */
export function EasyBook({ onClose, startDate }: { onClose: () => void; startDate?: string }) {
  const { salon } = useSalon();
  const { services, bookable } = useCatalog();
  const w = useWords();
  const refresh = useRefresh();
  const tz = salon.timezone;
  const today = todayInSalon(tz);
  const [step, setStep] = useState(1);
  const [client, setClient] = useState<ClientLite | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [staff, setStaff] = useState('');
  const [date, setDate] = useState(startDate && startDate > today ? startDate : today);
  const [time, setTime] = useState<number | null>(null);
  const chosen = picked.map((id) => services.find((s) => s.id === id)).filter((s) => !!s);
  const minutes = chosen.reduce((a, s) => a + s.duration_min, 0), total = chosen.reduce((a, s) => a + s.price_paise, 0);
  const person = bookable.find((s) => s.id === staff);

  // Everything that already fills this person's day: bookings, leave and closed time.
  const busy = useQuery({
    queryKey: ['appointments', salon.id, 'busy', date, staff], enabled: step === 4 && !!staff,
    queryFn: async () => {
      const from = zoned(date, '00:00', tz), to = zoned(addDays(date, 1), '00:00', tz);
      const [a, l] = await Promise.all([
        supabase.from('appointments').select('start_at, end_at').eq('salon_id', salon.id).eq('staff_id', staff).not('status', 'in', '(cancelled,no_show)').lt('start_at', to.toISOString()).gt('end_at', from.toISOString()),
        supabase.from('time_off').select('start_at, end_at').eq('salon_id', salon.id).or(`staff_id.is.null,staff_id.eq.${staff}`).lt('start_at', to.toISOString()).gt('end_at', from.toISOString()),
      ]);
      if (a.error) throw a.error;
      if (l.error) throw l.error;
      return [...a.data, ...l.data].map((x) => [(Date.parse(x.start_at) - from.getTime()) / 60_000, (Date.parse(x.end_at) - from.getTime()) / 60_000] as [number, number]);
    },
  });
  const works = !!person?.work_days.includes(dayOfWeek(date));
  const times = !busy.data || !person || !works ? [] : freeTimes({
    open: Math.max(toMin(salon.open_time), person.work_start ? toMin(person.work_start) : 0), close: Math.min(toMin(salon.close_time), person.work_end ? toMin(person.work_end) : 1440),
    step: salon.slot_minutes || 30, minutes, from: date === today ? minutesOfDay(new Date(), tz) : 0, busy: busy.data });

  const save = useMutation({
    mutationFn: () => rpc<string>('book_appointment', { p_salon: salon.id, p_client: client!.id, p_staff: staff, p_start: zoned(date, hhmm(time!), tz).toISOString(), p_service_ids: picked,
      p_source: 'phone', p_notes: null, p_appointment: null, p_force: false }),
    onSuccess: async () => { await refresh('appointments', 'dashboard', 'client'); setStep(5); },
    onError: () => { setTime(null); void busy.refetch(); },
  });
  const dayName = (d: string) => (d === today ? w.today : d === addDays(today, 1) ? w.tomorrow : formatDay(d, undefined, w.locale));
  const back = () => (step === 1 ? onClose() : setStep(step - 1));

  if (step === 5) return (
    <div className="ez ez-done">
      <CheckCircle2 size={72} strokeWidth={1.6} aria-hidden />
      <h1>{w.booked}</h1>
      <p className="ez-amount">{client?.full_name}</p>
      <p>{dayName(date)}, <span className="nb">{time12(hhmm(time ?? 0))}</span>, {person?.display_name}</p>
      <Link className="btn primary block ez-go" to={`/s/${salon.slug}/calendar?d=${date}`} onClick={onClose}>{w.bookedSeeDay}</Link>
      <button type="button" className="btn block ez-go" onClick={() => { setClient(null); setPicked([]); setStaff(''); setTime(null); save.reset(); setStep(1); }}>{w.bookAnother}</button>
      <Link className="btn ghost block" to={`/s/${salon.slug}`}>{w.home}</Link>
    </div>
  );
  if (step === 1) return <Step n={1} of={4} title={w.whoBook} onBack={back}><ClientStep onPick={(c) => { setClient(c); setStep(2); }} /></Step>;
  if (step === 2) return (
    <Step n={2} of={4} title={w.whatBook} onBack={back} foot={<button type="button" className="btn primary block ez-go" disabled={!chosen.length} onClick={() => setStep(3)}>{w.next}{chosen.length > 0 && <span className="num">{formatINR(total)}</span>}</button>}>
      <p className="ez-for"><b>{client?.full_name}</b></p>
      <ServiceStep value={picked} onChange={setPicked} />
    </Step>
  );
  if (step === 3) return <Step n={3} of={4} title={w.withWhom} onBack={back}><PersonStep value={staff} onChange={(id) => { setStaff(id); setTime(null); setStep(4); }} /></Step>;

  const parts: [string, number[]][] = [[w.morning, times.filter((m) => m < 720)], [w.afternoon, times.filter((m) => m >= 720 && m < 1020)], [w.evening, times.filter((m) => m >= 1020)]];
  return (
    <Step n={4} of={4} title={w.when} onBack={back} foot={<div className="stack">
      {save.error && <Problem tone="warn">{w.problem(errorMessage(save.error))}</Problem>}
      <button type="button" className="btn primary block ez-go ez-two" disabled={time === null || save.isPending} onClick={() => save.mutate()}>
        {save.isPending ? <span className="spinner" /> : <><span>{w.bookIt}</span>{time !== null && <span className="num">{dayName(date)}, <span className="nb">{time12(hhmm(time))}</span></span>}</>}</button></div>}>
      <p className="ez-for"><b>{client?.full_name}</b> {person?.display_name}</p>
      <div className="ez-days">{Array.from({ length: 7 }, (_, i) => addDays(today, i)).map((d) => (
        <button key={d} type="button" aria-pressed={date === d} onClick={() => { setDate(d); setTime(null); }}>{dayName(d)}</button>))}</div>
      <label className="field"><span>{w.otherDay}</span><input className="input" type="date" min={today} value={date} onChange={(e) => { if (e.target.value) { setDate(e.target.value); setTime(null); } }} /></label>
      {busy.error ? <Notice tone="bad">{w.problem(errorMessage(busy.error))}</Notice> : busy.isPending ? <Loading rows={2} /> : !times.length ? <Notice tone="info">{w.noTimes}</Notice>
        : parts.filter(([, l]) => l.length).map(([label, l]) => (
          <div key={label} className="stack"><h2>{label}</h2>
            <div className="ez-times">{l.map((m) => <button key={m} type="button" aria-pressed={time === m} onClick={() => setTime(m)}>{time12(hhmm(m))}</button>)}</div></div>))}
    </Step>
  );
}
