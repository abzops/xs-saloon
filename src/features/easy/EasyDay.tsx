import { useMutation } from '@tanstack/react-query';
import { CalendarOff, CalendarPlus, ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useCatalog, useRefresh, useSalon } from '../../app/salon';
import { StatusBadge, useToast } from '../../components/ui';
import { addDays, formatDay, formatTime, todayInSalon } from '../../lib/dates';
import { errorMessage } from '../../lib/errors';
import { rpc } from '../../lib/supabase';
import type { Appointment } from '../../lib/types';
import { useText } from './text';
import { useWords } from './words';

const GONE = ['cancelled', 'no_show'];

/** One day as a plain list in time order, with the next thing to do on each booking. */
export function EasyDay({ date, list, onDate, onOpen, onNew, onLeave }: {
  date: string; list: Appointment[]; onDate: (d: string | null) => void; onOpen: (id: string) => void; onNew: () => void; onLeave: () => void;
}) {
  const { salon, can } = useSalon();
  const { staffName } = useCatalog();
  const w = useWords();
  const { of } = useText();
  const refresh = useRefresh();
  const toast = useToast();
  const today = todayInSalon(salon.timezone);
  const [busy, setBusy] = useState('');
  const arrive = useMutation({
    mutationFn: (id: string) => { setBusy(id); return rpc('set_appointment_status', { p_salon: salon.id, p_appointment: id, p_status: 'arrived' }); },
    onSuccess: () => refresh('appointments', 'dashboard'), onError: (e) => toast(w.problem(errorMessage(e)), 'bad'),
  });
  const rows = [...list].sort((a, b) => Number(GONE.includes(a.status)) - Number(GONE.includes(b.status)) || Date.parse(a.start_at) - Date.parse(b.start_at));
  const title = date === today ? w.today : date === addDays(today, 1) ? w.tomorrow : formatDay(date, { weekday: 'long' }, w.locale);
  return (
    <div className="ez">
      <div className="ez-day">
        <button type="button" className="btn icon-btn" onClick={() => onDate(addDays(date, -1))} aria-label={w.prevDay}><ChevronLeft size={28} /></button>
        <div><h1>{title}</h1><p className="muted">{formatDay(date, { day: 'numeric', month: 'long' }, w.locale)}</p>
          <p className="muted">{w.nBookings(list.filter((a) => !GONE.includes(a.status)).length)}</p></div>
        <button type="button" className="btn icon-btn" onClick={() => onDate(addDays(date, 1))} aria-label={w.nextDay}><ChevronRight size={28} /></button>
      </div>
      {date !== today && <button type="button" className="btn block" onClick={() => onDate(null)}>{w.today}</button>}
      {can('calendar.manage') && <button type="button" className="btn primary block ez-go" onClick={onNew}><CalendarPlus size={24} /> {w.book}</button>}
      {!rows.length && <p className="muted ez-empty">{w.dayEmpty}</p>}
      {rows.map((a) => {
        const waiting = ['booked', 'confirmed'].includes(a.status), here = ['arrived', 'in_service'].includes(a.status);
        return (
          <article key={a.id} className={`card ez-appt${GONE.includes(a.status) ? ' gone' : ''}`}>
            <button type="button" className="ez-row" onClick={() => onOpen(a.id)}>
              <b className="ez-time num">{formatTime(a.start_at, salon.timezone)}</b>
              <span><b>{a.clients?.full_name}</b><small className="muted">{a.appointment_services.map((x) => x.name).join(', ')}, {staffName(a.staff_id)}</small><span><StatusBadge status={a.status} label={of('s', a.status)} /></span></span>
            </button>
            {can('calendar.manage') && waiting && date <= today && <button type="button" className="btn block" disabled={arrive.isPending && busy === a.id} onClick={() => arrive.mutate(a.id)}>{w.arrived}</button>}
            {can('billing.create') && here && <Link className="btn primary block" to={`/s/${salon.slug}/sales/new?appt=${a.id}`}>{w.makeBill}</Link>}
          </article>);
      })}
      {can('calendar.manage') && <button type="button" className="btn ghost block" onClick={onLeave}><CalendarOff size={20} /> {w.leave}</button>}
    </div>
  );
}
