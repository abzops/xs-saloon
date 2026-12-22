// The client's own booking, opened from the private link they get after booking.
import { useMutation, useQuery } from '@tanstack/react-query';
import { Phone } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { Empty, Logo, Notice, StatusBadge } from '../../components/ui';
import { formatDay, time12 } from '../../lib/dates';
import { errorMessage } from '../../lib/errors';
import { formatINR } from '../../lib/money';
import { rpc } from '../../lib/supabase';

type Mine = { ref: string; salon: string; slug: string; phone: string | null; address: string | null; city: string | null; status: string; start: string;
  staff: string; services: string[]; total_paise: number; can_cancel: boolean };
const UUID = /^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export function ManageBooking() {
  const { token = '' } = useParams();
  const [sure, setSure] = useState(false);
  const booking = useQuery({
    queryKey: ['my-booking', token],
    queryFn: () => (UUID.test(token) ? rpc<Mine | null>('public_booking', { p_token: token }) : Promise.resolve(null)),
  });
  const cancel = useMutation({ mutationFn: () => rpc('public_cancel', { p_token: token }), onSuccess: () => { setSure(false); void booking.refetch(); } });
  const b = booking.data;
  useEffect(() => { if (b) document.title = `Your booking at ${b.salon} | XS Salon`; }, [b]);

  if (booking.isPending) return <div className="center-screen" aria-busy="true"><span className="spinner" /></div>;
  if (booking.error) return <div className="center-screen"><Notice tone="bad">{errorMessage(booking.error)}</Notice></div>;
  if (!b) return <div className="center-screen"><Empty title="Booking not found"><p>Check the link, or call the salon.</p></Empty></div>;
  const [d, t] = b.start.split('T');
  const rows: [string, string][] = [['When', `${formatDay(d)}, ${time12(t)}`], ['With', b.staff], ['Services', b.services.join(', ')], ['Estimated', formatINR(b.total_paise)],
    ['Where', [b.address, b.city].filter(Boolean).join(', ')], ['Booking ref', b.ref]];
  return (
    <div className="bk">
      <header className="stack" style={{ paddingTop: 24 }}>
        <h1>{b.salon}</h1>
        <div><StatusBadge status={b.status} /></div>
      </header>
      <dl className="bk-facts">{rows.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      {cancel.error && <Notice tone="bad">{errorMessage(cancel.error)}</Notice>}
      {b.phone && <a className="btn block" href={`tel:${b.phone}`}><Phone size={18} /> Call the salon</a>}
      {b.can_cancel && (sure ? (
        <div className="card stack">
          <b>Cancel this booking?</b>
          <p className="muted">Your time opens up for someone else.</p>
          <button className="btn danger block" disabled={cancel.isPending} onClick={() => cancel.mutate()}>Yes, cancel booking</button>
          <button className="btn ghost block" onClick={() => setSure(false)}>Keep it</button>
        </div>
      ) : <button className="btn ghost block" onClick={() => setSure(true)}>Cancel booking</button>)}
      {!b.can_cancel && ['booked', 'confirmed'].includes(b.status) && <p className="muted">To change or cancel now, please call the salon.</p>}
      {['cancelled', 'no_show', 'completed'].includes(b.status) && <Link className="btn primary block" to={`/book/${b.slug}`}>Book again</Link>}
      <div className="bk-foot"><Logo width={96} /></div>
    </div>
  );
}
