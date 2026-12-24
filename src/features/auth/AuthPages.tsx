import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, Eye, EyeOff } from 'lucide-react';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { useAuth } from '../../app/auth';
import { Collapse, Logo, Notice, Segmented, useToast } from '../../components/ui';
import { LangSwitch } from '../../components/LangSwitch';
import { isUsername, loginEmail } from '../../lib/staffLogin';
import { linkError, rpc, supabase } from '../../lib/supabase';
import './auth.css';
import { tr, sayError } from '../../lib/tr';
import { useLang } from '../../lib/view';

const appUrl = () => new URL(import.meta.env.BASE_URL, window.location.origin).toString();
const icon = `${import.meta.env.BASE_URL}brand/icon-512.png`;

/** Apple-style centred column: app icon, large title, grouped fields. */
function AuthLayout({ children, back = true }: { children: ReactNode; back?: boolean }) {
  useLang();
  return (
    <div className="ios-auth">
      <div className="ios-top">
        {back && <Link className="ios-back" to="/" aria-label={tr('Back to home')}><ChevronLeft size={22} /> {tr('Home')}</Link>}
        <LangSwitch />
      </div>
      <main className="ios-auth-col">
        <img className="app-icon" src={icon} alt="XS Salon" width={76} height={76} />
        {children}
      </main>
      <footer className="ios-auth-foot"><Logo width={96} /></footer>
    </div>
  );
}

/** One row of an iOS grouped form; the label floats up while typing. */
function Row({ label, type = 'text', value, onChange, autoComplete, inputMode, trailing, tabIndex }: {
  label: string; type?: string; value: string; onChange: (v: string) => void; autoComplete?: string;
  inputMode?: 'email' | 'tel' | 'text'; trailing?: ReactNode; tabIndex?: number;
}) {
  useLang();
  const id = useId();
  return (
    <div className="g-row">
      <input id={id} className="g-input" type={type} value={value} placeholder=" " autoComplete={autoComplete}
        inputMode={inputMode} onChange={(e) => onChange(e.target.value)} tabIndex={tabIndex} />
      <label htmlFor={id}>{label}</label>
      {trailing}
    </div>
  );
}

function PasswordRow({ value, onChange, autoComplete, tabIndex }: {
  value: string; onChange: (v: string) => void; autoComplete: string; tabIndex?: number;
}) {
  useLang();
  const [show, setShow] = useState(false);
  return (
    <Row label={tr('Password')} type={show ? 'text' : 'password'} value={value} onChange={onChange} autoComplete={autoComplete} tabIndex={tabIndex}
      trailing={
        <button type="button" className="g-eye" onClick={() => setShow((s) => !s)} aria-label={show ? tr('Hide password') : tr('Show password')} tabIndex={tabIndex}>
          {show ? <EyeOff size={19} /> : <Eye size={19} />}
        </button>
      } />
  );
}

export function LoginPage() {
  useLang();
  const { session } = useAuth();
  const [params] = useSearchParams();
  const [mode, setMode] = useState<'signin' | 'signup' | 'reset'>(params.get('mode') === 'signup' ? 'signup' : 'signin');
  // The WhatsApp message to staff opens /login?u=<username>.
  const [email, setEmail] = useState(params.get('u') ?? '');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(linkError);
  const [sent, setSent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (session) return <Navigate to="/" replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({ email: loginEmail(email), password });
        if (error && isUsername(email) && /Invalid login credentials/i.test(error.message)) throw new Error('Username or password is incorrect. Ask the salon owner if you need a new password.');
        if (error) throw error;
      } else if (mode === 'signup') {
        if (password.length < 8) throw new Error('Password should be at least 8 characters');
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { display_name: name.trim() }, emailRedirectTo: appUrl() },
        });
        if (error) throw error;
        if (!data.session) setSent(tr('Check {0} for a confirmation link, then sign in.', email.trim()));
      } else {
        if (isUsername(email)) throw new Error('With a username, the salon owner gives you a new password. Ask them.');
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: appUrl() });
        if (error) throw error;
        setSent(tr('If {0} has an account, a reset link is on its way.', email.trim()));
      }
    } catch (err) {
      setError(sayError(err));
    } finally {
      setBusy(false);
    }
  }

  const title = mode === 'signin' ? tr('Sign in to XS Salon') : mode === 'signup' ? tr('Create your account') : tr('Reset password');
  const sub = mode === 'signin' ? tr('Welcome back.') : mode === 'signup' ? tr('14 days free. Every feature.') : tr('We’ll email you a link.');
  const action = mode === 'signin' ? tr('Sign in') : mode === 'signup' ? tr('Create account') : tr('Send link');
  const ready = !!email && (mode === 'reset' || !!password) && (mode !== 'signup' || !!name.trim());

  return (
    <AuthLayout>
      <div className="ios-titles">
        <h1 key={title} className="swap">{title}</h1>
        <p key={sub} className="swap muted">{sub}</p>
      </div>

      {mode !== 'reset' && (
        <Segmented
          label={tr('Account')}
          value={mode}
          onChange={(v) => { setMode(v); setError(null); setSent(null); }}
          options={[{ value: 'signin', label: tr('Sign in') }, { value: 'signup', label: tr('Create account') }]}
        />
      )}

      {sent ? (
        <Notice tone="ok">{sent}</Notice>
      ) : (
        <form className="ios-form" onSubmit={submit} noValidate>
          <div className="group">
            <Collapse open={mode === 'signup'}>
              <Row label={tr('Your name')} value={name} onChange={setName} autoComplete="name" tabIndex={mode === 'signup' ? 0 : -1} />
            </Collapse>
            <Row label={mode === 'signin' ? tr('Email or username') : tr('Email')} type="email" inputMode="email" value={email} onChange={setEmail} autoComplete={mode === 'signin' ? 'username' : 'email'} />
            <Collapse open={mode !== 'reset'}>
              <PasswordRow value={password} onChange={setPassword} tabIndex={mode !== 'reset' ? 0 : -1}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} />
            </Collapse>
          </div>
          {mode === 'signup' && <p className="g-note">{tr('Use at least 8 characters.')}</p>}
          {error && <Notice tone="bad">{error}</Notice>}
          <button className="btn primary block xl" disabled={busy || !ready}>
            {busy ? <span className="spinner" /> : <span key={action} className="swap">{action}</span>}
          </button>
        </form>
      )}

      {mode === 'signin' && !sent && (
        <button type="button" className="text-link" onClick={() => { setMode('reset'); setError(null); }}>{tr('Forgot password?')}</button>
      )}
      {mode === 'reset' && (
        <button type="button" className="text-link" onClick={() => { setMode('signin'); setSent(null); }}>{tr('Back to sign in')}</button>
      )}
    </AuthLayout>
  );
}

export function SetNewPassword() {
  useLang();
  const { clearRecovery } = useAuth();
  const toast = useToast();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: async () => {
      if (password.length < 8) throw new Error('Password should be at least 8 characters');
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
    },
    onSuccess: () => { toast(tr('Password updated')); clearRecovery(); },
    onError: (e) => setError(sayError(e)),
  });
  return (
    <AuthLayout back={false}>
      <div className="ios-titles"><h1>{tr('New password')}</h1><p className="muted">{tr('Use at least 8 characters.')}</p></div>
      <form className="ios-form" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <div className="group"><PasswordRow value={password} onChange={setPassword} autoComplete="new-password" /></div>
        {error && <Notice tone="bad">{error}</Notice>}
        <button className="btn primary block xl" disabled={save.isPending || password.length < 8}>{tr('Save password')}</button>
      </form>
    </AuthLayout>
  );
}

/** A login made by a salon owner cannot start a new salon. If the owner turned it off, say so. */
export function SetupSalon() {
  useLang();
  const { session } = useAuth();
  if (!session?.user.app_metadata?.xs_staff_login) return <NewSalon />;
  return <LoginOff />;
}

/** Both languages at once: this person cannot reach the language choice. */
export function LoginOff() {
  useLang();
  return (
    <AuthLayout back={false}>
      <div className="ios-titles">
        <h1>{tr('Your login is turned off')}</h1><p className="muted">{tr('Ask the salon owner.')}</p>
        <h2 lang="ml">നിങ്ങളുടെ ലോഗിൻ ഓഫ് ആണ്</h2><p className="muted" lang="ml">സലൂൺ ഉടമയോട് ചോദിക്കുക.</p>
      </div>
      <button type="button" className="btn block xl" onClick={() => supabase.auth.signOut()}>{tr('Sign out')}</button>
    </AuthLayout>
  );
}

function NewSalon() {
  useLang();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const create = useMutation({
    mutationFn: async () => {
      const id = await rpc<string>('create_salon', { p_name: name.trim(), p_phone: phone || null, p_city: city || null });
      const { data, error } = await supabase.from('salons').select('slug').eq('id', id).single();
      if (error) throw error;
      return data.slug as string;
    },
    onSuccess: async (slug) => {
      await qc.invalidateQueries({ queryKey: ['my-salons'] });
      navigate(`/s/${slug}`, { replace: true });
    },
  });
  return (
    <AuthLayout back={false}>
      <div className="ios-titles"><h1>{tr('Set up your salon')}</h1><p className="muted">{tr('Your 14-day trial starts now. We add a starter menu you can edit.')}</p></div>
      <form className="ios-form" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
        <div className="group">
          <Row label={tr('Salon name')} value={name} onChange={setName} autoComplete="organization" />
          <Row label={tr('Salon phone (optional)')} type="tel" inputMode="tel" value={phone} onChange={setPhone} autoComplete="tel" />
          <Row label={tr('City (optional)')} value={city} onChange={setCity} autoComplete="address-level2" />
        </div>
        {create.error && <Notice tone="bad">{sayError(create.error)}</Notice>}
        <button className="btn primary block xl" disabled={create.isPending || name.trim().length < 2}>
          {create.isPending ? <span className="spinner" /> : tr('Create salon')}
        </button>
      </form>
      <button type="button" className="text-link" onClick={() => supabase.auth.signOut()}>{tr('Sign out')}</button>
    </AuthLayout>
  );
}
