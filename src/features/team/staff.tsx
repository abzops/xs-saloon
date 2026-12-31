// Shared by the Team page and Easy view: saving a person, making their login, and the "send it on WhatsApp" screen.
import { useMutation, useQuery } from '@tanstack/react-query';
import { Copy, MessageCircle } from 'lucide-react';
import { useState } from 'react';
import { useRefresh, useSalon } from '../../app/salon';
import { waLink } from '../../components/salon';
import { Notice, Segmented, useToast } from '../../components/ui';
import { errorMessage } from '../../lib/errors';
import { credentialsText, loginUrl, type Credentials } from '../../lib/staffLogin';
import { createStaffLogin, resetStaffPassword } from '../../lib/staffLoginApi';
import { rpc } from '../../lib/supabase';
import type { Role, Staff } from '../../lib/types';
import { useLang, type AppLang } from '../../lib/view';
import { useWords } from '../easy/words';

// Calendar colours: distinct, readable on light and dark surfaces.
export const COLORS = ['#2A78D6', '#EB6834', '#1BAF7A', '#EDA100', '#9B5DE5', '#E0457B', '#00A3B4', '#6B7A8F'];
export type Made = { creds: Credentials; reset: boolean };

/** Staff logins in use and allowed on this plan. The database checks the limit again. */
export function useLoginRoom(enabled: boolean) {
  const { salon } = useSalon();
  const q = useQuery({ queryKey: ['login-room', salon.id], enabled, queryFn: () => rpc<{ used: number; limit: number | null }>('staff_login_room', { p_salon: salon.id }) });
  const limit = q.data?.limit ?? null;
  return { limit, full: limit !== null && q.data!.used >= limit };
}

export type SaveStaff = Partial<Staff> & { display_name: string; role: Role; color: string };
/** Saves the person and, if asked, makes their login. If only the login fails, the person is still saved. */
export function useSaveStaff() {
  const { salon } = useSalon();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async ({ s, withLogin = false }: { s: SaveStaff; withLogin?: boolean }): Promise<{ id: string; made?: Made; loginError?: string }> => {
      const id = await rpc<string>('save_staff', {
        p_salon: salon.id, p_staff: s.id ?? null, p_display_name: s.display_name.trim(), p_role: s.role, p_title: s.title || null, p_phone: s.phone || null,
        p_email: s.email || null, p_color: s.color, p_commission_bp: s.commission_bp ?? 0, p_product_commission_bp: s.product_commission_bp ?? 0, p_bookable: s.bookable ?? true,
        p_work_days: s.work_days ?? [1, 2, 3, 4, 5, 6], p_work_start: s.work_start || null, p_work_end: s.work_end || null, p_status: s.status ?? 'active',
      });
      if (!withLogin) return { id };
      try { return { id, made: { creds: await createStaffLogin(salon.id, id), reset: false } }; }
      catch (e) { return { id, loginError: errorMessage(e) }; }
    },
    onSettled: () => refresh('team', 'login-room'),
  });
}

/** Makes a login for someone already in the team, or a new password for a username login. */
export function useStaffLogin() {
  const { salon } = useSalon();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async (s: Pick<Staff, 'id' | 'username'>): Promise<Made> => ({ creds: await (s.username ? resetStaffPassword : createStaffLogin)(salon.id, s.id), reset: !!s.username }),
    onSettled: () => refresh('team', 'login-room'),
  });
}
/** Owners and people with their own email account manage their own password. */
export const canMakeLogin = (s: Partial<Staff>) => !!s.id && s.role !== 'owner' && s.status === 'active' && (!!s.username || !s.user_id);

/** "anu.nair" → ["anu.", "nair"]. No look-behind pattern: iPhones below iOS 16.4 can't read it and the page won't open. */
const dotParts = (value: string) => value.match(/[^.]*\.|[^.]+$/g) ?? [value];

/** Large, but never broken in the middle of a word: a long username shrinks, and may only turn after the dot. */
export function Username({ value, whole = false }: { value: string; whole?: boolean }) {
  const parts = whole ? [value] : dotParts(value);
  const longest = Math.max(...parts.map((p) => p.length));
  return <span className="cred-value" style={{ fontSize: `min(1.35rem, calc(100cqw / ${(longest * 0.72).toFixed(1)}))` }}>{parts.map((p, i) => <span key={i}>{i > 0 && <wbr />}{p}</span>)}</span>;
}

/** A username in a list: whole, and it may only turn after its dot. */
export function UsernameText({ value }: { value: string }) {
  const parts = dotParts(value);
  const longest = Math.max(...parts.map((p) => p.length));
  return <span className="cred-value" style={{ fontSize: `min(1em, ${(60 / (longest * 0.62)).toFixed(1)}vw)` }}>{parts.map((p, i) => <span key={i}>{i > 0 && <wbr />}{p}</span>)}</span>;
}

/** Shown once: the username, the password and one big WhatsApp button. */
export function LoginDetails({ made: { creds, reset }, preview = false, words }: { made: Made; preview?: boolean; words?: AppLang }) {
  const { salon } = useSalon();
  const toast = useToast();
  const w = useWords(words);
  const [appLang] = useLang();
  const [lang, setLang] = useState<AppLang>(appLang);
  const text = credentialsText(lang, creds, salon.name, loginUrl(creds.username), reset);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); toast(w.copied); } catch { toast(w.copyFailed, 'bad'); }
  };
  return (
    <div className="stack lg">
      <dl className="cred">
        <div><dt>{w.username}</dt><dd data-testid="staff-username"><Username value={creds.username} /></dd></div>
        <div><dt>{w.password}</dt><dd data-testid="staff-password"><Username value={creds.password} whole /></dd></div>
      </dl>
      <Notice tone="warn">{w.onceOnly}</Notice>
      {creds.phone
        ? <a className="btn primary block xl ez-go" href={waLink(creds.phone, text)} target="_blank" rel="noopener noreferrer"><MessageCircle size={22} aria-hidden /> {w.sendLogin}</a>
        : <Notice>{w.noNumber}</Notice>}
      <button type="button" className="btn block" onClick={copy}><Copy size={18} aria-hidden /> {w.copyLogin}</button>
      <div className="stack">
        <span className="muted">{w.messageLang}</span>
        <Segmented label={w.messageLang} value={lang} onChange={setLang} options={[{ value: 'en', label: 'English' }, { value: 'ml', label: 'മലയാളം' }]} />
      </div>
      {preview && <pre className="cred-message">{text}</pre>}
    </div>
  );
}
