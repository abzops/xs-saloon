import {
  ALargeSmall, BarChart3, CalendarDays, Home, LogOut, Menu, Package, ReceiptIndianRupee, Scissors, Settings, Users, UsersRound,
} from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type ComponentType } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { AppearanceButton, AppearanceControl } from '../components/Appearance';
import { Logo, Notice, Sheet } from '../components/ui';
import { setTransition } from '../lib/motion';
import { days, planAccess, planName } from '../lib/plan';
import { supabase } from '../lib/supabase';
import { ROLE_LABEL } from '../lib/types';
import { useView } from '../lib/view';
import { useWords } from '../features/easy/words';
import { useSalon } from './salon';

type NavItem = { to: string; label: string; icon: ComponentType<{ size?: number; strokeWidth?: number }>; perm?: string };

const NAV: NavItem[] = [
  { to: '', label: 'Home', icon: Home },
  { to: 'calendar', label: 'Calendar', icon: CalendarDays },
  { to: 'sales', label: 'Sales', icon: ReceiptIndianRupee, perm: 'billing.create' },
  { to: 'clients', label: 'Clients', icon: Users },
  { to: 'services', label: 'Services', icon: Scissors },
  { to: 'team', label: 'Team', icon: UsersRound },
  { to: 'inventory', label: 'Inventory', icon: Package },
  { to: 'reports', label: 'Reports', icon: BarChart3, perm: 'reports.view' },
  { to: 'settings', label: 'Settings', icon: Settings },
];

// Transparent badge: black on light backgrounds, white on dark (brand rule).
const mark = `${import.meta.env.BASE_URL}brand/badge-black.svg`;
const markOnDark = `${import.meta.env.BASE_URL}brand/badge-white.svg`;

export function Shell() {
  const { salon, role, can, canWrite, subscription } = useSalon();
  const [more, setMore] = useState(false);
  const [view, setView] = useView();
  const w = useWords();
  const easy = view === 'easy';
  const say = (label: string) => (easy ? ({ Home: w.home, Calendar: w.bookings, Sales: w.bills, Clients: w.clients } as Record<string, string>)[label] ?? label : label);
  const swap = () => { setView(easy ? 'full' : 'easy'); setMore(false); };
  // Only the signed-in app changes size, never the public pages.
  useEffect(() => { document.documentElement.dataset.view = view; return () => { delete document.documentElement.dataset.view; }; }, [view]);
  const location = useLocation();
  const items = NAV.filter((n) => !n.perm || can(n.perm));
  const primary = items.slice(0, 4);
  const overflow = items.slice(4);
  const base = `/s/${salon.slug}`;
  const link = (n: NavItem) => (n.to ? `${base}/${n.to}` : base);
  const onOverflowRoute = overflow.some((n) => location.pathname.startsWith(link(n)));
  const plan = planAccess(subscription);
  const onPlan = location.pathname === `${base}/plan`;
  const planLine = salon.status !== 'active' ? 'This salon is suspended. You can view and export, but changes are paused. Write to support@xelorsoft.com.'
    : plan.state === 'ended' ? `Your ${plan.hadPlan ? 'plan' : 'free trial'} has ended. You can view and export everything, but changes and online booking are paused.`
    : plan.state === 'grace' ? `Your plan has ended. Changes pause in ${days(plan.daysLeft)}.`
    : plan.state === 'trial' && plan.daysLeft <= 4 ? `Your free trial ends in ${days(plan.daysLeft)}.`
    : plan.state === 'paid' && plan.daysLeft <= 5 && role === 'owner' ? `Your plan ends in ${days(plan.daysLeft)}.` : null;
  const tab = () => setTransition('tab');

  // Liquid Glass tab bar: an indicator glides to the active tab.
  const tabbar = useRef<HTMLElement>(null);
  const indicator = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const place = () => {
      const active = tabbar.current?.querySelector<HTMLElement>('a.active, button.active');
      const ind = indicator.current;
      if (!ind) return;
      if (!active) { ind.style.opacity = '0'; return; }
      ind.style.opacity = '1';
      ind.style.width = `${active.offsetWidth}px`;
      ind.style.transform = `translateX(${active.offsetLeft}px)`;
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [location.pathname, more, view, w]);

  return (
    <div className="shell">
      {/* Laptop and tablet landscape: full sidebar. Tablet portrait: icon rail. */}
      <nav className="sidebar" aria-label="Main">
        <Logo onDark width={148} className="logo full" />
        <img className="rail-mark" src={markOnDark} alt="Xelorsoft" width={36} height={36} />
        <div className="gym-block">
          <strong>{salon.name}</strong>
          <span>XS Salon{plan.state === 'paid' || plan.state === 'grace' ? ` ${planName(plan.plan)}` : ''} · {ROLE_LABEL[role]}</span>
          {plan.state === 'trial' && <span>Trial ends in {days(plan.daysLeft)}</span>}
        </div>
        {items.map((n) => (
          <NavLink key={n.label} to={link(n)} end={!n.to} onClick={tab} title={say(n.label)}>
            <n.icon size={20} strokeWidth={1.9} /> <span className="nav-label">{say(n.label)}</span>
          </NavLink>
        ))}
        <div className="grow" />
        <button className="signout" onClick={swap} title={easy ? w.fullView : w.easyView}><ALargeSmall size={20} strokeWidth={1.9} /> <span className="nav-label">{easy ? w.fullView : w.easyView}</span></button>
        <AppearanceButton className="signout" />
        <button className="signout" onClick={() => supabase.auth.signOut()} title="Sign out">
          <LogOut size={20} strokeWidth={1.9} /> <span className="nav-label">Sign out</span>
        </button>
      </nav>

      <div className="content">
        <header className="topbar">
          <img className="brand-mark only-light" src={mark} alt="" width={26} height={26} />
          <img className="brand-mark only-dark" src={markOnDark} alt="" width={26} height={26} />
          <span className="gym">{salon.name}</span>
        </header>
        <main className="main">
          {planLine && !onPlan && (
            <div style={{ marginBottom: 20 }}>
              <Notice tone={canWrite ? 'info' : 'warn'}><span className="plan-line"><span>{planLine}{role !== 'owner' && plan.state !== 'trial' && salon.status === 'active' ? ' Ask the owner to choose a plan.' : ''}</span>
                {role === 'owner' && salon.status === 'active' && <Link className="btn small" to={`${base}/plan`}>See plans</Link>}</span></Notice>
            </div>
          )}
          <Outlet />
        </main>
      </div>

      {/* Phone: iOS-style tab bar */}
      <nav className="tabbar" aria-label="Main" ref={tabbar}>
        <span className="tab-indicator" ref={indicator} aria-hidden />
        {primary.map((n) => (
          <NavLink key={n.label} to={link(n)} end={!n.to} onClick={tab}>
            <n.icon size={23} strokeWidth={1.8} /> <span>{say(n.label)}</span>
          </NavLink>
        ))}
        <button onClick={() => setMore(true)} className={onOverflowRoute || more ? 'active' : ''} aria-haspopup="dialog">
          <Menu size={23} strokeWidth={1.8} /> <span>{easy ? w.more : 'More'}</span>
        </button>
      </nav>

      {more && (
        <Sheet title="More" onClose={() => setMore(false)}>
          <div className="appearance-row">
            <span>Appearance</span>
            <AppearanceControl />
          </div>
          <ul className="list grouped">
            {overflow.map((n) => (
              <li key={n.label}>
                <NavLink className="item" to={link(n)} onClick={() => { tab(); setMore(false); }}>
                  <n.icon size={20} /> <span className="main-col"><span className="title">{n.label}</span></span>
                </NavLink>
              </li>
            ))}
            <li>
              <button className="item" onClick={swap}>
                <ALargeSmall size={20} /> <span className="main-col"><span className="title">{easy ? w.fullView : w.easyView}</span></span>
              </button>
            </li>
            <li>
              <button className="item" onClick={() => supabase.auth.signOut()}>
                <LogOut size={20} /> <span className="main-col"><span className="title">Sign out</span></span>
              </button>
            </li>
          </ul>
        </Sheet>
      )}
    </div>
  );
}
