import '@fontsource/manrope/latin-400.css';
import '@fontsource/manrope/latin-600.css';
import './styles/app.css';
import './styles/elevation.css';
import './styles/salon.css';
import './styles/easy.css';
import './lib/theme';
import './lib/fitInputs';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy, StrictMode, Suspense, useEffect, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  createBrowserRouter, createRoutesFromElements, Link, Navigate, Outlet, Route, RouterProvider, useParams, useRouteError, useSearchParams,
} from 'react-router';
import { AuthProvider, useAuth } from './app/auth';
import { SalonProvider, useMySalons, useSalon, useSalonBySlug } from './app/salon';
import { Shell } from './app/Shell';
import { Empty, Loading, Notice, ToastProvider } from './components/ui';
import { LoginOff, LoginPage, SetNewPassword, SetupSalon } from './features/auth/AuthPages';
import { Dashboard } from './features/dashboard/Dashboard';
import { EasyBill } from './features/easy/EasyBill';
import { EasyHome } from './features/easy/EasyHome';
import { CalendarPage } from './features/calendar/CalendarPage';
import { LandingPage } from './features/landing/LandingPage';
import { useView, useLang } from './lib/view';
import { linkError } from './lib/supabase';
import { tr, sayError } from './lib/tr';

const SalesPage = lazy(() => import('./features/sales/SalesPage').then((m) => ({ default: m.SalesPage })));
const NewBillPage = lazy(() => import('./features/sales/NewBillPage').then((m) => ({ default: m.NewBillPage })));
const InvoicePage = lazy(() => import('./features/sales/InvoicePage').then((m) => ({ default: m.InvoicePage })));
const ClientsPage = lazy(() => import('./features/clients/ClientsPage').then((m) => ({ default: m.ClientsPage })));
const ClientDetail = lazy(() => import('./features/clients/ClientDetail').then((m) => ({ default: m.ClientDetail })));
const ServicesPage = lazy(() => import('./features/services/ServicesPage').then((m) => ({ default: m.ServicesPage })));
const TeamPage = lazy(() => import('./features/team/TeamPage').then((m) => ({ default: m.TeamPage })));
const EasyTeam = lazy(() => import('./features/easy/EasyTeam').then((m) => ({ default: m.EasyTeam })));
const InventoryPage = lazy(() => import('./features/inventory/InventoryPage').then((m) => ({ default: m.InventoryPage })));
const ReportsPage = lazy(() => import('./features/reports/ReportsPage').then((m) => ({ default: m.ReportsPage })));
const SettingsPage = lazy(() => import('./features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const PlanPage = lazy(() => import('./features/plan/PlanPage').then((m) => ({ default: m.PlanPage })));
const BookingPage = lazy(() => import('./features/booking/BookingPage').then((m) => ({ default: m.BookingPage })));

const ManageBooking = lazy(() => import('./features/booking/ManageBooking').then((m) => ({ default: m.ManageBooking })));

// Refuse to render inside a frame.
if (window.top !== window.self) {
  document.documentElement.style.display = 'none';
  throw new Error('Framing is not allowed');
}

window.addEventListener('unhandledrejection', (e) => {
  const r = e.reason as { name?: string; message?: string } | undefined;
  if ((r?.name === 'InvalidStateError' || r?.name === 'AbortError') && /transition/i.test(r.message ?? '')) e.preventDefault();
});

// After a new release the old page's files are gone. Reload once to pick up the new ones.
window.addEventListener('vite:preloadError', (e) => {
  try {
    if (Date.now() - Number(sessionStorage.getItem('xs-reloaded') ?? 0) < 30_000) return;
    sessionStorage.setItem('xs-reloaded', String(Date.now()));
  } catch { return; }
  e.preventDefault();
  window.location.reload();
});

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: true },
    mutations: { retry: false },
  },
});

function Splash() {
  useLang();
  return <div className="center-screen" aria-busy="true"><span className="spinner" /></div>;
}

function RequireAuth() {
  useLang();
  const { session, loading, recovering } = useAuth();
  if (loading) return <Splash />;
  if (recovering) return <SetNewPassword />;
  if (!session) return <Navigate to="/" replace />;
  return <Outlet />;
}

/** Any crash while showing a screen: say so plainly and offer a way out. */
function Crash() {
  useLang();
  const error = useRouteError();
  console.error(error);
  return (
    <div className="center-screen"><Empty title={tr('This screen didn\'t load')}>
      <p>{tr('Your saved work is safe. Reload to try again. If it keeps happening, write to support@xelorsoft.com.')}</p>
      <button className="btn primary" onClick={() => window.location.reload()}>{tr('Reload')}</button>
    </Empty></div>
  );
}

/** Signed out: landing page. Signed in: straight to the salon. */
function Root() {
  useLang();
  const { session, loading, recovering } = useAuth();
  if (loading) return <Splash />;
  if (recovering) return <SetNewPassword />;
  if (!session && linkError) return <Navigate to="/login" replace />;
  if (!session) return <LandingPage />;
  return <Home />;
}

function Home() {
  useLang();
  const salons = useMySalons();
  if (salons.isPending) return <Splash />;
  if (salons.error) return <div className="center-screen"><Notice tone="bad">{sayError(salons.error)}</Notice></div>;
  if (salons.data.length === 0) return <Navigate to="/setup" replace />;
  const saved = localStorage.getItem('xs-salon');
  const pick = salons.data.find((s) => s.slug === saved) ?? salons.data[0];
  return <Navigate to={`/s/${pick.slug}`} replace />;
}

/** The address is wrong, or the owner turned this person's login off. */
function NoSalon() {
  useLang();
  const { session } = useAuth();
  const { data, error, isFetching, refetch } = useMySalons();
  useEffect(() => { void refetch(); }, [refetch]); // the list may be from before the login was turned off
  if (isFetching) return <Splash />;
  if (session?.user.app_metadata?.xs_staff_login && !error && !data?.length) return <LoginOff />;
  return <div className="center-screen"><Empty title={tr('Salon not found')}><Link className="btn" to="/">{tr('Go home')}</Link></Empty></div>;
}

function SalonLayout() {
  useLang();
  const { slug } = useParams();
  const ctx = useSalonBySlug(slug);
  if (ctx.isPending) return <Splash />;
  if (ctx.error) return <div className="center-screen"><Notice tone="bad">{sayError(ctx.error)}</Notice></div>;
  if (!ctx.data) return <NoSalon />;
  try { localStorage.setItem('xs-salon', ctx.data.salon.slug); } catch { /* storage blocked */ }
  return <SalonProvider key={ctx.data.salon.id} value={ctx.data}><Shell /></SalonProvider>;
}

/** Easy view or Full view, as chosen on this device. `?full=1` opens the detailed bill or team page once. */
function HomeScreen() { return useView()[0] === 'easy' ? <EasyHome /> : <Dashboard />; }
function BillScreen() {
  useLang();
  const [view] = useView();
  const [params] = useSearchParams();
  return view === 'easy' && !params.get('full') ? <EasyBill /> : <NewBillPage />;
}
function TeamScreen() {
  useLang();
  const [view] = useView();
  const [params] = useSearchParams();
  return view === 'easy' && !params.get('full') ? <EasyTeam /> : <TeamPage />;
}

function Allow({ perm, children }: { perm?: string; children: ReactNode }) {
  useLang();
  const { can } = useSalon();
  if (perm && !can(perm)) return <Empty title={tr('No access')}>{tr('Ask the salon owner for access.')}</Empty>;
  return <Suspense fallback={<Loading rows={5} />}>{children}</Suspense>;
}

const router = createBrowserRouter(
  createRoutesFromElements(
    <Route errorElement={<Crash />}>
      <Route path="/" element={<Root />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/book/:slug" element={<Suspense fallback={<Splash />}><BookingPage /></Suspense>} />
      <Route path="/booking/:token" element={<Suspense fallback={<Splash />}><ManageBooking /></Suspense>} />
      <Route element={<RequireAuth />}>
        <Route path="/setup" element={<SetupSalon />} />
        <Route path="/s/:slug" element={<SalonLayout />}>
          <Route index element={<HomeScreen />} />
          <Route path="calendar" element={<CalendarPage />} />
          <Route path="sales" element={<Allow perm="billing.create"><SalesPage /></Allow>} />
          <Route path="sales/new" element={<Allow perm="billing.create"><BillScreen /></Allow>} />
          <Route path="sales/:invoiceId" element={<Allow><InvoicePage /></Allow>} />
          <Route path="clients" element={<Allow><ClientsPage /></Allow>} />
          <Route path="clients/:clientId" element={<Allow><ClientDetail /></Allow>} />
          <Route path="services" element={<Allow><ServicesPage /></Allow>} />
          <Route path="team" element={<Allow><TeamScreen /></Allow>} />
          <Route path="inventory" element={<Allow><InventoryPage /></Allow>} />
          <Route path="reports" element={<Allow perm="reports.view"><ReportsPage /></Allow>} />
          <Route path="settings" element={<Allow><SettingsPage /></Allow>} />
          <Route path="plan" element={<Allow><PlanPage /></Allow>} />
          <Route path="*" element={<Empty title={tr('Page not found')} />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Route>,
  ),
  { basename: import.meta.env.BASE_URL.replace(/\/$/, '') || '/' },
);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
