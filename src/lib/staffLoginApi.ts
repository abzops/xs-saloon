// Calls the staff-login Edge Function (make a login, reset a password).
import type { Credentials } from './staffLogin';
import { supabase } from './supabase';

async function call(action: 'create' | 'reset', salon: string, staff: string): Promise<Credentials> {
  const { data, error } = await supabase.functions.invoke('staff-login', { body: { action, salon, staff } });
  if (error) {
    if (/Failed to (fetch|send)|NetworkError|Load failed/i.test(error.message)) throw new Error('No connection. Check the internet and try again.');
    let msg = 'Something went wrong. Please try again.';
    try { const b = await (error as { context?: Response }).context?.json(); if (b?.error) msg = b.error; } catch { /* not JSON */ }
    throw new Error(msg);
  }
  return data as Credentials;
}
export const createStaffLogin = (salon: string, staff: string) => call('create', salon, staff);
export const resetStaffPassword = (salon: string, staff: string) => call('reset', salon, staff);
