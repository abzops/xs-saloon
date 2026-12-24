import { Link } from 'react-router';
import { useSalon } from '../app/salon';
import { tr } from '../lib/tr';
import { useLang } from '../lib/view';

/** Shown where a feature is not on the salon's plan. */
export function Locked({ title, children }: { title: string; children: string }) {
  useLang();
  const { salon, role } = useSalon();
  return (
    <section className="card stack">
      <h2>{title}</h2>
      <p className="muted">{children} {tr('It comes with the Growth and Pro plans.')}</p>
      {role === 'owner' ? <Link className="btn" style={{ justifySelf: 'start' }} to={`/s/${salon.slug}/plan`}>{tr('See plans')}</Link> : <p className="muted">{tr('Ask the owner to change plan.')}</p>}
    </section>
  );
}
