import { useMutation, useQuery } from '@tanstack/react-query';
import { CalendarOff, CalendarPlus, ChevronLeft, ChevronRight, Pencil, Phone, ReceiptIndianRupee } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useCatalog, useRefresh, useSalon } from '../../app/salon';
import { ClientPicker, ReasonSheet, ServicePicker, WhatsAppButton, type ClientLite } from '../../components/salon';
import { Empty, Field, Loading, Notice, Segmented, Sheet, StatusBadge, initials, useToast, Select } from '../../components/ui';
import { addDays, dateOf, dayOfWeek, formatDay, formatTime, minutesOfDay, time12, todayInSalon, zoned } from '../../lib/dates';
import { errorMessage } from '../../lib/errors';
import { formatINR } from '../../lib/money';
import { rpc, supabase } from '../../lib/supabase';
import { useView, useLang } from '../../lib/view';
import { useText } from '../easy/text';
import { EasyBook } from '../easy/EasyBook';
import { EasyDay } from '../easy/EasyDay';
import { type Appointment, type Staff, type TimeOff } from '../../lib/types';
import { tr, count, sayError } from '../../lib/tr';

/** px per hour, growing with the phone's own "larger text" setting so the words still fit. */
const textScale = () => Math.max(1, (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) / 16);

/** Bookings of one person that share a time stand side by side instead of on top of each other. */
function lanes(list: Appointment[], hh: number) {
  const place: Record<string, { lane: number; of: number }> = {};
  let group: string[] = [], ends: number[] = [];
  const close = () => { for (const id of group) place[id].of = ends.length; group = []; ends = []; };
  for (const a of [...list].sort((x, y) => Date.parse(x.start_at) - Date.parse(y.start_at))) {
    const start = Date.parse(a.start_at), end = Math.max(Date.parse(a.end_at), start + (24 / hh) * 36e5);
    if (ends.length && ends.every((e) => e <= start)) close();
    let lane = ends.findIndex((e) => e <= start);
    if (lane < 0) lane = ends.length;
    ends[lane] = end; group.push(a.id); place[a.id] = { lane, of: 1 };
  }
  close();
  return { place, most: Math.max(1, ...Object.values(place).map((p) => p.of)) };
}

/** One booking on the calendar. A long name wraps; where only one line fits it becomes "Aleyamma K.". Lines that don't fit are left out whole, never cut. */
function Block({ a, tz, style, onOpen }: { a: Appointment; tz: string; style: CSSProperties; onOpen: () => void }) {
  useLang();
  const box = useRef<HTMLButtonElement>(null), name = useRef<HTMLElement>(null);
  const full = a.clients?.full_name ?? '';
  const [first, second] = full.split(/\s+/);
  useLayoutEffect(() => {
    const fit = () => {
      const css = getComputedStyle(box.current!), b = name.current!;
      b.textContent = full;
      if (b.offsetHeight > box.current!.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom) + 1) b.textContent = `${first}${second ? ` ${[...second][0]}.` : ''}`;
    };
    fit();
    const ro = new ResizeObserver(fit); ro.observe(box.current!);
    return () => ro.disconnect();
  }, [full, first, second]);
  return (
    <button ref={box} className={`appt ${a.status}`} style={style} aria-label={`${full}, ${formatTime(a.start_at, tz)}`} onClick={onOpen}>
      <b ref={name} />
      <span className="s">{formatTime(a.start_at, tz)} · {a.appointment_services.map((x) => x.name).join(', ')}</span>
      <StatusBadge status={a.status} />
    </button>
  );
}

const toMin = (t: string) => { const [h, m] = t.slice(0, 5).split(':').map(Number); return h * 60 + m; };
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const CLOSED = ['cancelled', 'no_show'];

export function CalendarPage() {
  useLang();
  const [view] = useView();
  const { t, w } = useText();
  const { salon, can } = useSalon();
  const { activeTeam, loading: catLoading } = useCatalog();
  const tz = salon.timezone;
  const [params, setParams] = useSearchParams();
  const today = todayInSalon(tz);
  const date = params.get('d') || today;
  // A link names the booking to open (?a=…). It is used once and then leaves the address, before the popup
  // opens: with it still there, Back from a page opened out of the popup would open the popup again (QA, 24 Dec).
  const linked = params.get('a');
  const [openAppt, setOpenAppt] = useState<string | null>(null);
  const openId = linked ? null : openAppt;
  // Home → Book (?new=1) works the same way: once, or a closed booking form comes back after Back (QA, 25 Dec).
  const linkedNew = params.has('new');
  const [openForm, setForm] = useState<FormInit | null>(null);
  const form = linkedNew ? null : openForm;
  const [staffFilter, setStaffFilter] = useState('');
  const [leaving, setLeaving] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const set = (k: string, v: string | null) => setParams((p) => { if (v) p.set(k, v); else p.delete(k); p.delete('new'); return p; }, { replace: true });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (linked) { setOpenAppt(linked); set('a', null); } }, [linked]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (linkedNew) { if (can('calendar.manage')) setForm({}); set('new', null); } }, [linkedNew]);

  const appts = useQuery({
    queryKey: ['appointments', salon.id, 'day', date],
    queryFn: async () => {
      const { data, error } = await supabase.from('appointments')
        .select('*, clients(id, full_name, phone, visit_count, tags, notes), appointment_services(*)')
        .eq('salon_id', salon.id).gte('start_at', zoned(date, '00:00', tz).toISOString()).lt('start_at', zoned(addDays(date, 1), '00:00', tz).toISOString())
        .order('start_at');
      if (error) throw error;
      return data as unknown as Appointment[];
    },
    refetchInterval: 60_000,
  });

  const dayStart = zoned(date, '00:00', tz).getTime();
  const leave = useQuery({
    queryKey: ['time-off', salon.id, date],
    queryFn: async () => {
      const { data, error } = await supabase.from('time_off').select('*').eq('salon_id', salon.id)
        .lt('start_at', zoned(addDays(date, 1), '00:00', tz).toISOString()).gt('end_at', new Date(dayStart).toISOString());
      if (error) throw error;
      return data as TimeOff[];
    },
  });
  const list = appts.data ?? [];
  // Show early or late appointments even when they fall outside opening hours.
  const open = list.reduce((m, a) => Math.min(m, Math.floor(minutesOfDay(a.start_at, tz) / 60) * 60), toMin(salon.open_time));
  const close = list.reduce((m, a) => Math.max(m, Math.ceil((minutesOfDay(a.end_at, tz) || 1440) / 60) * 60), toMin(salon.close_time));
  const cols = activeTeam.filter((s) => (s.bookable || list.some((a) => a.staff_id === s.id)) && (!staffFilter || s.id === staffFilter));
  const scale = textScale(), HH = 72 * scale;
  const laid = Object.fromEntries(cols.map((s) => [s.id, lanes(list.filter((a) => a.staff_id === s.id), HH)]));
  const colW = (id: string) => scale * (laid[id].most > 1 ? 132 * laid[id].most : 180), timesW = 56 * scale;
  const calW = timesW + cols.reduce((n, s) => n + colW(s.id), 0);
  const isToday = date === today;
  const nowMin = minutesOfDay(new Date(), tz);
  const slots: number[] = []; for (let m = open; m < close; m += 15) slots.push(m);
  const dow = dayOfWeek(date);
  const away = (id: string | null, m: number) => (leave.data ?? []).some((o) => (o.staff_id === null || o.staff_id === id)
    && Date.parse(o.start_at) < dayStart + (m + 15) * 60_000 && Date.parse(o.end_at) > dayStart + m * 60_000);
  const closedDay = (leave.data ?? []).find((o) => o.staff_id === null);
  const off = (s: Staff, m: number) => m < toMin(salon.open_time) || m >= toMin(salon.close_time) || away(s.id, m) || !s.work_days.includes(dow) || (!!s.work_start && m < toMin(s.work_start)) || (!!s.work_end && m >= toMin(s.work_end));
  const counts = list.reduce<Record<string, number>>((acc, a) => ((acc[a.status] = (acc[a.status] ?? 0) + 1), acc), {});
  const current = list.find((a) => a.id === openId);

  useLayoutEffect(() => {
    if (scroller.current && appts.data) {
      const target = isToday ? nowMin : list.length ? minutesOfDay(list[0].start_at, tz) : open;
      scroller.current.scrollTop = Math.max(0, ((target - open) / 60) * HH - 90);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, !!appts.data]);

  const easy = view === 'easy';
  if (easy && form && !form.id) return <EasyBook startDate={date} onClose={() => setForm(null)} />;

  return (
    <div className="stack lg">
      {easy ? (appts.error ? <Notice tone="bad">{w.problem(errorMessage(appts.error))}</Notice> : appts.isPending ? <Loading rows={6} /> : <>
        {closedDay && <Notice tone="info">{t('closedDay')}{closedDay.reason ? `: ${closedDay.reason}` : ''}.</Notice>}
        <EasyDay date={date} list={list} onDate={(d) => set('d', d)} onOpen={setOpenAppt} onNew={() => setForm({ date })} onLeave={() => setLeaving(true)} /></>) : <>
      <div className="page-head">
        <h1>{tr('Calendar')}</h1>
        {can('calendar.manage') && (
          <button className="btn primary" onClick={() => setForm({ date })} aria-label={tr('New appointment')}>
            <CalendarPlus size={18} /> <span className="btn-text">{tr('New appointment')}</span>
          </button>
        )}
      </div>

      <div className="cal-bar">
        <span className="day-title">{formatDay(date, { weekday: 'long', day: 'numeric', month: 'short' })}</span>
        <span className="day-nav">
        <button className="btn icon-btn" onClick={() => set('d', addDays(date, -1))} aria-label={tr('Previous day')}><ChevronLeft size={20} /></button>
        <button className="btn small" disabled={isToday} onClick={() => set('d', null)}>{tr('Today')}</button>
        <button className="btn icon-btn" onClick={() => set('d', addDays(date, 1))} aria-label={tr('Next day')}><ChevronRight size={20} /></button>
        </span>
        <input type="date" className="input" value={date} onChange={(e) => e.target.value && set('d', e.target.value)} aria-label={tr('Pick a date')} />
        <Select style={{ width: 'auto', minHeight: 42 }} value={staffFilter} onChange={(e) => setStaffFilter(e.target.value)} aria-label={tr('Team member')}>
          <option value="">{tr('Whole team')}</option>
          {activeTeam.filter((s) => s.bookable).map((s) => <option key={s.id} value={s.id}>{s.display_name}</option>)}
        </Select>
        {can('calendar.manage') && <button className="btn small" onClick={() => setLeaving(true)}><CalendarOff size={16} /> {tr('Leave')}</button>}
      </div>

      <div className="cal-summary">
        <span className="badge neutral">{(() => { const n = list.filter((a) => !CLOSED.includes(a.status)).length; return count(n, '{0} appointment', '{0} appointments'); })()}</span>
        {(['booked', 'confirmed', 'arrived', 'in_service', 'completed', 'cancelled', 'no_show'] as const).filter((k) => counts[k]).map((k) => (
          <span key={k} className="row" style={{ gap: 4 }}><StatusBadge status={k} /><span className="muted num" style={{ fontSize: 'var(--t-sm)' }}>{counts[k]}</span></span>
        ))}
      </div>

      {closedDay && <Notice tone="info">{tr('Salon closed')}{closedDay.reason ? `: ${closedDay.reason}` : ''}. {tr('Online booking is off for this time.')}</Notice>}
      {appts.error ? <Notice tone="bad">{sayError(appts.error)}</Notice> : (appts.isPending || catLoading) ? <Loading rows={6} /> : !cols.length ? (
        <div className="card"><Empty title={tr('No bookable team members')}>{tr('Add stylists to start booking.')} <Link to={`/s/${salon.slug}/team`}>{tr('Team')}</Link></Empty></div>
      ) : (
        <div className="cal" ref={scroller} style={{ ['--hh' as string]: `${HH}px` }}>
          <div className="cal-head" style={{ minWidth: calW }}>
            <div className="cal-corner" style={{ width: timesW }} />
            {cols.map((s) => (
              <div key={s.id} className="cal-colh" style={{ minWidth: colW(s.id) }}><span className="dot" style={{ background: s.color }} /><span className="who">{s.display_name}</span>
                <span className="count num">{list.filter((a) => a.staff_id === s.id && !CLOSED.includes(a.status)).length}</span></div>
            ))}
          </div>
          <div className="cal-body" style={{ minWidth: calW }}>
            <div className="cal-times" style={{ width: timesW }}>{slots.map((m) => <div key={m}>{m % 60 === 0 && <span>{time12(hhmm(m)).replace(':00', '')}</span>}</div>)}</div>
            {cols.map((s) => (
              <div key={s.id} className="cal-col" style={{ minWidth: colW(s.id) }}>
                {slots.map((m) => {
                  const closed = off(s, m);
                  return <div key={m} className={`cal-slot${(m + 15) % 60 === 0 ? ' hour' : ''}${closed ? ' off' : can('calendar.manage') ? ' open' : ''}`}
                    onClick={() => !closed && can('calendar.manage') && setForm({ staff_id: s.id, date, time: hhmm(m) })} />;
                })}
                {list.filter((a) => a.staff_id === s.id).map((a) => {
                  const st = minutesOfDay(a.start_at, tz), en = minutesOfDay(a.end_at, tz) || 24 * 60;
                  const top = ((st - open) / 60) * HH, h = Math.max(((en - st) / 60) * HH - 3, 24);
                  const { lane, of } = laid[s.id].place[a.id];
                  return <Block key={a.id} a={a} tz={tz} onOpen={() => setOpenAppt(a.id)} style={{ top, height: h, left: `calc(${(lane / of) * 100}% + 4px)`, right: `calc(${(1 - (lane + 1) / of) * 100}% + 4px)`,
                    paddingBlock: h < 34 * scale ? 2 : undefined, ['--staff' as string]: s.color }} />;
                })}
                {isToday && nowMin >= open && nowMin <= close && <div className="now-line" style={{ top: ((nowMin - open) / 60) * HH }} />}
              </div>
            ))}
          </div>
        </div>
      )}

      </>}

      {leaving && <LeaveSheet date={date} onClose={() => setLeaving(false)} />}
      {form && <AppointmentSheet init={form} onClose={() => setForm(null)} onSaved={(d) => { setForm(null); if (d !== date) set('d', d); }} />}
      {current && !form && <AppointmentDetail a={current} onClose={() => setOpenAppt(null)}
        onEdit={() => { setForm({ id: current.id, client: current.clients as ClientLite, staff_id: current.staff_id, date: dateOf(current.start_at, tz),
          time: hhmm(minutesOfDay(current.start_at, tz)), service_ids: current.appointment_services.map((x) => x.service_id).filter(Boolean) as string[], notes: current.notes ?? '' }); setOpenAppt(null); }} />}
    </div>
  );
}

export type FormInit = { id?: string; client?: ClientLite | null; staff_id?: string; date?: string; time?: string; service_ids?: string[]; notes?: string };

export function AppointmentSheet({ init, onClose, onSaved }: { init: FormInit; onClose: () => void; onSaved: (date: string) => void }) {
  useLang();
  const { salon } = useSalon();
  const { bookable, services } = useCatalog();
  const { t, of, w } = useText();
  const refresh = useRefresh();
  const toast = useToast();
  const tz = salon.timezone;
  const step = salon.slot_minutes || 15;
  const now = minutesOfDay(new Date(), tz);
  const [client, setClient] = useState<ClientLite | null>(init.client ?? null);
  const [serviceIds, setServiceIds] = useState<string[]>(init.service_ids ?? []);
  const [staff, setStaff] = useState(init.staff_id ?? bookable[0]?.id ?? '');
  const [date, setDate] = useState(init.date ?? todayInSalon(tz));
  const [time, setTime] = useState(init.time ?? hhmm(Math.min(Math.max(Math.ceil(now / step) * step, toMin(salon.open_time)), toMin(salon.close_time) - step)));
  const [source, setSource] = useState('walk_in');
  const [notes, setNotes] = useState(init.notes ?? '');
  const [conflict, setConflict] = useState(false);
  const chosen = serviceIds.map((id) => services.find((s) => s.id === id)).filter((s): s is NonNullable<typeof s> => !!s);
  const minutes = chosen.reduce((a, s) => a + s.duration_min, 0), total = chosen.reduce((a, s) => a + s.price_paise, 0);
  const times: string[] = []; for (let m = toMin(salon.open_time); m < toMin(salon.close_time); m += step) times.push(hhmm(m));
  if (!times.includes(time)) times.unshift(time);

  const save = useMutation({
    mutationFn: (force: boolean) => rpc<string>('book_appointment', {
      p_salon: salon.id, p_client: client!.id, p_staff: staff, p_start: zoned(date, time, tz).toISOString(), p_service_ids: serviceIds,
      p_source: source, p_notes: notes || null, p_appointment: init.id ?? null, p_force: force,
    }),
    onSuccess: async () => { await refresh('appointments', 'dashboard', 'client'); toast(t(init.id ? 'apptUpdated' : 'apptBooked')); onSaved(date); },
    onError: (e) => { if (/already has an appointment|on leave|marked closed/.test(errorMessage(e))) setConflict(true); },
  });

  // The message and "Book anyway" are both seen without scrolling.
  const foot = useRef<HTMLDivElement>(null);
  useEffect(() => { if (save.error) foot.current?.scrollIntoView({ block: 'end' }); }, [save.error, conflict]);

  return (
    <Sheet title={t(init.id ? 'editAppt' : 'newAppt')} onClose={onClose}>
      <form className="stack lg" onSubmit={(e) => { e.preventDefault(); save.mutate(false); }}>
        <Field label={t('client')}><ClientPicker value={client} onChange={setClient} /></Field>
        <div className="field"><span>{t('services')}</span><ServicePicker value={serviceIds} onChange={setServiceIds} /></div>
        <Field label={t('stylist')}>
          <Select value={staff} onChange={(e) => { setStaff(e.target.value); setConflict(false); }}>
            {bookable.map((s) => <option key={s.id} value={s.id}>{s.display_name}{s.title ? ` — ${s.title}` : ''}</option>)}
          </Select>
        </Field>
        <div className="grid-2">
          <Field label={t('date')}><input type="date" className="input" value={date} onChange={(e) => { setDate(e.target.value); setConflict(false); }} /></Field>
          <Field label={t('time')}><Select value={time} onChange={(e) => { setTime(e.target.value); setConflict(false); }}>
            {times.map((t) => <option key={t} value={t}>{time12(t)}</option>)}</Select></Field>
        </div>
        {!init.id && (
          <div className="field"><span>{t('bookedVia')}</span>
            <div className="scroll-x"><Segmented label={t('bookedVia')} value={source} onChange={setSource}
              options={['walk_in', 'phone', 'whatsapp', 'instagram'].map((k) => ({ value: k, label: of('via', k) }))} /></div></div>
        )}
        <Field label={t('notes')}><textarea className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t('notesHint')} /></Field>
        {chosen.length > 0 && <div className="total-line"><span className="muted">{t('min', minutes)}</span><b className="num">{formatINR(total)}</b></div>}
        <div className="stack" ref={foot} style={{ scrollMarginBottom: 24 }}>
          {save.error && <Notice tone={conflict ? 'warn' : 'bad'}>{conflict ? t('pickAnother', w.problem(errorMessage(save.error))) : w.problem(errorMessage(save.error))}</Notice>}
          <button className="btn primary block xl" disabled={save.isPending || !client || !serviceIds.length || !staff}>
            {save.isPending ? <span className="spinner" /> : t(init.id ? 'saveChanges' : 'bookAppt')}
          </button>
          {conflict && <button type="button" className="btn danger block" disabled={save.isPending} onClick={() => save.mutate(true)}>{t('bookAnyway')}</button>}
        </div>
      </form>
    </Sheet>
  );
}

function AppointmentDetail({ a, onClose, onEdit }: { a: Appointment; onClose: () => void; onEdit: () => void }) {
  useLang();
  const { t, of, w } = useText();
  const { salon, can } = useSalon();
  const { team } = useCatalog();
  const refresh = useRefresh();
  const toast = useToast();
  const navigate = useNavigate();
  const [closing, setClosing] = useState<null | 'cancelled' | 'no_show'>(null);
  const s = team.find((t) => t.id === a.staff_id);
  const total = a.appointment_services.reduce((x, y) => x + y.price_paise, 0);
  const isOpen = !['completed', 'cancelled', 'no_show'].includes(a.status);
  const canEdit = can('calendar.manage');
  const base = `/s/${salon.slug}`;
  const setStatus = useMutation({
    mutationFn: (p: { status: string; reason?: string }) => rpc('set_appointment_status', { p_salon: salon.id, p_appointment: a.id, p_status: p.status, p_reason: p.reason ?? null }),
    onSuccess: async () => { await refresh('appointments', 'dashboard'); toast(t('updated')); },
    onError: (e) => toast(w.problem(errorMessage(e)), 'bad'),
  });

  return (
    <Sheet title={t('appointment')} onClose={onClose}>
      <div className="stack lg">
        <div className="detail-head">
          <span className="avatar" aria-hidden>{initials(a.clients?.full_name ?? '?')}</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <Link to={`${base}/clients/${a.client_id}`} style={{ textDecoration: 'none' }}><h2 style={{ fontSize: 'min(var(--t-lg), 5vw)' }}>{a.clients?.full_name}</h2></Link>
            <p className="muted" style={{ fontSize: 'var(--t-sm)' }}><span className="nb">{a.clients?.phone}</span> · <span className="nb">{w.visits(a.clients?.visit_count ?? 0)}</span></p>
          </div>
          <a className="btn icon-btn" href={`tel:${a.clients?.phone}`} aria-label={t('call')}><Phone size={18} /></a>
        </div>
        <ul className="list grouped wrap">
          <li className="item" style={{ cursor: 'default' }}><span className="main-col"><span className="meta">{t('when')}</span>
            <span className="title">{formatDay(dateOf(a.start_at, salon.timezone), undefined, w.locale)}, <span className="nb">{formatTime(a.start_at, salon.timezone)} –</span> <span className="nb">{formatTime(a.end_at, salon.timezone)}</span></span></span></li>
          <li className="item" style={{ cursor: 'default' }}><span className="main-col"><span className="meta">{t('with')}</span>
            <span className="title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span className="dot" style={{ background: s?.color }} />{s?.display_name}</span></span>
            <span className="end-col"><StatusBadge status={a.status} label={of('s', a.status)} /><span className="tag">{of('via', a.source)}</span></span></li>
          {a.appointment_services.map((x) => (
            <li key={x.id} className="item" style={{ cursor: 'default', minHeight: 50 }}><span className="main-col"><span className="title">{x.name}</span><span className="meta num">{t('min', x.duration_min)}</span></span>
              <b className="num">{formatINR(x.price_paise)}</b></li>
          ))}
          <li className="item" style={{ cursor: 'default', minHeight: 50 }}><span className="main-col"><span className="title">{t('estimated')}</span></span><b className="num">{formatINR(total)}</b></li>
        </ul>
        {(a.notes || a.clients?.notes) && (
          <Notice tone="info">{a.notes && <div><b>{t('bookingNote')}</b> {a.notes}</div>}{a.clients?.notes && <div><b>{t('clientNote')}</b> {a.clients.notes}</div>}</Notice>
        )}
        {a.cancel_reason && <p className="muted">{t('reasonIs', a.cancel_reason)}</p>}

        {isOpen && canEdit && (
          <div className="row">
            {a.status === 'booked' && <button className="btn" disabled={setStatus.isPending} onClick={() => setStatus.mutate({ status: 'confirmed' })}>{t('confirm')}</button>}
            {['booked', 'confirmed'].includes(a.status) && <button className="btn" disabled={setStatus.isPending} onClick={() => setStatus.mutate({ status: 'arrived' })}>{t('markArrived')}</button>}
            {a.status === 'arrived' && <button className="btn" disabled={setStatus.isPending} onClick={() => setStatus.mutate({ status: 'in_service' })}>{t('startService')}</button>}
            <button className="btn" onClick={onEdit}><Pencil size={16} /> {t('reschedule')}</button>
            {a.clients?.phone && <WhatsAppButton phone={a.clients.phone} kind="reminder" label={t('reminder')}
              facts={{ name: a.clients.full_name, start: a.start_at, services: a.appointment_services.map((x) => x.name).join(', ') }} />}
          </div>
        )}
        {isOpen && can('billing.create') && (
          <button className="btn primary block xl" onClick={() => navigate(`${base}/sales/new?appt=${a.id}`)}><ReceiptIndianRupee size={18} /> {t('checkout')}</button>
        )}
        {a.invoice_id && <Link className="btn block" to={`${base}/sales/${a.invoice_id}`}><ReceiptIndianRupee size={18} /> {t('viewBill')}</Link>}
        {isOpen && canEdit && (
          <div className="row">
            <button className="btn ghost small" onClick={() => setClosing('no_show')}>{t('noShow')}</button>
            <button className="btn danger small" onClick={() => setClosing('cancelled')}>{t('cancel')}</button>
          </div>
        )}
      </div>
      {closing && <ReasonSheet title={t(closing === 'cancelled' ? 'cancel' : 'noShowTitle')} required={false}
        warning={t(closing === 'cancelled' ? 'cancelWarn' : 'noShowWarn')}
        confirmLabel={t(closing === 'cancelled' ? 'cancel' : 'noShow')} onClose={() => setClosing(null)}
        onConfirm={(reason) => setStatus.mutateAsync({ status: closing, reason })} />}
    </Sheet>
  );
}

/** Staff leave and salon holidays. Blocks the time on the calendar and online. */
function LeaveSheet({ date, onClose }: { date: string; onClose: () => void }) {
  useLang();
  const { salon, me } = useSalon();
  const { t, w } = useText();
  const { activeTeam, staffName } = useCatalog();
  const refresh = useRefresh();
  const toast = useToast();
  const tz = salon.timezone;
  const boss = me.role === 'owner' || me.role === 'manager';
  const people = me.role === 'stylist' ? activeTeam.filter((s) => s.id === me.id) : activeTeam.filter((s) => s.bookable);
  const [who, setWho] = useState(people[0]?.id ?? (boss ? 'salon' : ''));
  const [from, setFrom] = useState(date);
  const [to, setTo] = useState(date);
  const [allDay, setAllDay] = useState(true);
  const [start, setStart] = useState(salon.open_time.slice(0, 5));
  const [end, setEnd] = useState(salon.close_time.slice(0, 5));
  const [reason, setReason] = useState('');
  const upcoming = useQuery({
    queryKey: ['time-off', salon.id, 'upcoming'],
    queryFn: async () => {
      const { data, error } = await supabase.from('time_off').select('*').eq('salon_id', salon.id).gt('end_at', new Date().toISOString()).order('start_at').limit(30);
      if (error) throw error;
      return data as TimeOff[];
    },
  });
  const add = useMutation({
    mutationFn: () => rpc<{ clashes: number }>('add_time_off', {
      p_salon: salon.id, p_staff: who === 'salon' ? null : who, p_reason: reason || null,
      p_start: zoned(from, allDay ? '00:00' : start, tz).toISOString(),
      p_end: (allDay ? zoned(addDays(to < from ? from : to, 1), '00:00', tz) : zoned(from, end, tz)).toISOString(),
    }),
    onSuccess: async (r) => {
      await refresh('time-off');
      if (r.clashes) toast(t(r.clashes === 1 ? 'clash1' : 'clashes', r.clashes), 'bad');
      else toast(t('leaveAdded'));
      onClose();
    },
  });
  const [asking, setAsking] = useState('');   // one tap never removes a leave: the row asks first (UI/UX, 25 Dec)
  const remove = useMutation({
    mutationFn: (id: string) => rpc('remove_time_off', { p_salon: salon.id, p_id: id }),
    onSuccess: async () => { await refresh('time-off'); toast(t('leaveRemoved')); },
    onError: (e) => toast(w.problem(errorMessage(e)), 'bad'),
  });
  const day = (d: string) => formatDay(d, undefined, w.locale);
  const span = (o: TimeOff) => {
    const a = dateOf(o.start_at, tz), last = dateOf(new Date(Date.parse(o.end_at) - 1000), tz);
    const whole = minutesOfDay(o.start_at, tz) === 0 && minutesOfDay(o.end_at, tz) === 0;
    if (!whole) return `${day(a)}, ${formatTime(o.start_at, tz)} – ${formatTime(o.end_at, tz)}`;
    return a === last ? day(a) : `${day(a)} – ${day(last)}`;
  };
  return (
    <Sheet title={t('leaveTitle')} onClose={onClose}>
      <form className="stack lg" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
        <Field label={t('who')}><Select value={who} onChange={(e) => setWho(e.target.value)}>
          {people.map((s) => <option key={s.id} value={s.id}>{s.display_name}</option>)}
          {boss && <option value="salon">{t('wholeSalon')}</option>}</Select></Field>
        <Segmented label={t('length')} value={allDay ? 'days' : 'hours'} onChange={(v) => setAllDay(v === 'days')}
          options={[{ value: 'days', label: t('fullDays') }, { value: 'hours', label: t('someHours') }]} />
        <div className="grid-2">
          <Field label={t(allDay ? 'from' : 'date')}><input className="input" type="date" value={from} onChange={(e) => { setFrom(e.target.value); if (to < e.target.value) setTo(e.target.value); }} /></Field>
          {allDay && <Field label={t('to')}><input className="input" type="date" min={from} value={to} onChange={(e) => setTo(e.target.value)} /></Field>}
        </div>
        {!allDay && <div className="grid-2">
          <Field label={t('starts')}><input className="input" type="time" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
          <Field label={t('ends')}><input className="input" type="time" value={end} onChange={(e) => setEnd(e.target.value)} /></Field></div>}
        <Field label={t('reasonOptional')}><input className="input" maxLength={120} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        {add.error && <Notice tone="bad">{w.problem(errorMessage(add.error))}</Notice>}
        <button className="btn primary block xl" disabled={add.isPending || !who || !from || !to}>{t('addLeave')}</button>
        {!!upcoming.data?.length && <ul className="list grouped wrap">{upcoming.data.map((o) => (
          <li key={o.id} className="item" style={{ cursor: 'default', flexWrap: 'wrap' }}>
            <span className="main-col"><span className="title">{o.staff_id ? staffName(o.staff_id) : t('closedDay')}</span>
              <span className="meta"><span>{span(o)}</span>{o.reason && <span>{o.reason}</span>}</span></span>
            {(boss || (o.staff_id && (me.role !== 'stylist' || o.staff_id === me.id))) &&
              (asking === o.id
                ? <span className="ask-row" role="group" aria-label={t('removeLeave')}><b>{t('removeLeave')}</b>
                  <button type="button" className="btn small" autoFocus onClick={() => setAsking('')}>{t('keepIt')}</button>
                  <button type="button" className="btn small danger" disabled={remove.isPending} onClick={() => remove.mutate(o.id)}>{t('remove')}</button></span>
                : <button type="button" className="btn small ghost" onClick={() => setAsking(o.id)}>{t('remove')}</button>)}
          </li>))}</ul>}
      </form>
    </Sheet>
  );
}
