import { Link } from 'react-router';
import { useSalon } from '../app/salon';

/** Shown where a feature is not on the salon's plan. */
export function Locked({ title, children }: { title: string; children: string }) {
  const { salon, role } = useSalon();
  return (
    <section className="card stack">
      <h2>{title}</h2>
      <p className="muted">{children} It comes with the Growth and Pro plans.</p>
      {role === 'owner' ? <Link className="btn" style={{ justifySelf: 'start' }} to={`/s/${salon.slug}/plan`}>See plans</Link> : <p className="muted">Ask the owner to change plan.</p>}
    </section>
  );
}
