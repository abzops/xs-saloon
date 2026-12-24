import { useQuery } from '@tanstack/react-query';
import { CalendarDays, CalendarPlus, ChevronRight, ReceiptIndianRupee, Search } from 'lucide-react';
import { Link } from 'react-router';
import { useCatalog, useSalon } from '../../app/salon';
import { Loading, Notice } from '../../components/ui';
import { addDays, formatDay, formatTime, zoned } from '../../lib/dates';
import { errorMessage } from '../../lib/errors';
import { formatINR } from '../../lib/money';
import { rpc, supabase } from '../../lib/supabase';
import type { Appointment } from '../../lib/types';
import { LangSwitch } from '../../components/LangSwitch';
import { useWords } from './words';

type Summary = { today: string; revenue_today?: number; bills_today?: number; appts_today: number; clients_total: number };

/** Four big buttons, today's sales, and who is coming. Nothing else. */
export function EasyHome() {
  const { salon, role, can } = useSalon();
  const { staffName } = useCatalog();
  const w = useWords();
  const base = `/s/${salon.slug}`;
  const summary = useQuery({ queryKey: ['dashboard', salon.id], queryFn: () => rpc<Summary>('dashboard_summary', { p_salon: salon.id }), refetchInterval: 60_000 });
  const today = summary.data?.today;
  const next = useQuery({
    queryKey: ['appointments', salon.id, 'easy-next', today], enabled: !!today, refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('appointments').select('id, start_at, end_at, status, staff_id, clients(id, full_name, phone, visit_count), appointment_services(name)')
        .eq('salon_id', salon.id).gte('end_at', new Date().toISOString()).lt('start_at', zoned(addDays(today!, 1), '00:00', salon.timezone).toISOString())
        .in('status', ['booked', 'confirmed', 'arrived', 'in_service']).order('start_at').limit(5);
      if (error) throw error;
      return data as unknown as Appointment[];
    },
  });
  if (summary.isPending) return <Loading rows={6} />;
  if (summary.error) return <Notice tone="bad">{w.problem(errorMessage(summary.error))}</Notice>;
  const s = summary.data;
  return (
    <div className="ez ez-home">
      <div className="ez-top"><span className="muted">{formatDay(s.today, { weekday: 'long', day: 'numeric', month: 'long' }, w.locale)}</span><LangSwitch /></div>
      <h1>{w.hello}</h1>
      <nav className="ez-tiles" aria-label={w.hello}>
        {can('billing.create') && <Link className="ez-tile main" to={`${base}/sales/new`}><ReceiptIndianRupee size={34} /><b>{w.newBill}</b><small>{w.newBillSub}</small></Link>}
        {can('calendar.manage') && <Link className="ez-tile" to={`${base}/calendar?new=1`}><CalendarPlus size={34} /><b>{w.book}</b><small>{w.bookSub}</small></Link>}
        <Link className="ez-tile" to={`${base}/calendar`}><CalendarDays size={34} /><b>{w.todayList}</b><small>{w.nBookings(s.appts_today)}</small></Link>
        <Link className="ez-tile" to={`${base}/clients`}><Search size={34} /><b>{w.findClient}</b><small>{w.findClientSub}</small></Link>
      </nav>
      {s.revenue_today !== undefined && (can('billing.create') || can('reports.view')) && (
        <Link className="ez-sales" to={`${base}/sales`}><span className="sum"><span>{w.salesToday}<small>{w.nBills(s.bills_today ?? 0)}</small></span><b className="num">{formatINR(s.revenue_today)}</b></span><ChevronRight size={24} aria-hidden /></Link>)}
      {role === 'owner' && s.clients_total === 0 && (
        <section className="stack"><h2>{w.start}</h2><div className="ez-list">
          {([['services', w.startServices], ['team', w.startTeam], ['settings', w.startHours]] as const).map(([to, label]) => (
            <Link key={to} className="ez-row" to={`${base}/${to}`}><span><b>{label}</b></span><ChevronRight size={24} aria-hidden /></Link>))}</div></section>)}
      <section className="stack">
        <h2>{w.comingUp}</h2>
        {next.isPending ? <Loading rows={2} /> : !next.data?.length ? <p className="muted">{w.nothing}</p> : (
          <div className="ez-list">{next.data.map((a) => (
            <Link key={a.id} className="ez-row" to={`${base}/calendar?a=${a.id}`}>
              <b className="ez-time num">{formatTime(a.start_at, salon.timezone)}</b>
              <span><b>{a.clients?.full_name}</b><small className="muted">{a.appointment_services.map((x) => x.name).join(', ')}, {staffName(a.staff_id)}</small></span>
              <ChevronRight size={24} aria-hidden /></Link>))}</div>)}
      </section>
    </div>
  );
}
