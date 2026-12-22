// Staff logins made by the owner: a username and password instead of an email (same as XS Arena).
// Behind the scenes the username maps to an internal address that is never mailed.
import type { Role } from './types';
import type { AppLang } from './view';

export const STAFF_LOGIN_DOMAIN = 'staff.xelorsoft.com';

/** What the sign-in form sends: an email as typed, or a username mapped to its login address. */
export function loginEmail(input: string): string {
  const v = input.trim();
  return v.includes('@') ? v : `${v.toLowerCase()}@${STAFF_LOGIN_DOMAIN}`;
}
export const isUsername = (input: string) => !!input.trim() && !input.includes('@');

export type Credentials = { username: string; password: string; name: string; phone: string | null; role: Role };

export function loginUrl(username: string, origin = window.location.origin): string {
  const url = new URL('/login', origin);
  url.searchParams.set('u', username);
  return url.toString();
}

/** The WhatsApp message with the login details, in English or Malayalam. */
export function credentialsText(lang: AppLang, c: Credentials, salon: string, url: string, reset = false): string {
  const first = c.name.split(' ')[0];
  if (lang === 'ml') {
    const head = reset ? `ഹായ് ${first}, ${salon}-ന്റെ XS Salon പാസ്‌വേഡ് മാറ്റി. പുതിയ വിവരങ്ങൾ:` : `ഹായ് ${first}, ${salon}-ന്റെ XS Salon ആപ്പിൽ നിങ്ങളെ ചേർത്തു. ലോഗിൻ വിവരങ്ങൾ:`;
    return `${head}\n\nഇവിടെ തുറക്കുക: ${url}\nUsername: ${c.username}\nPassword: ${c.password}\n\nഈ പാസ്‌വേഡ് മറ്റാർക്കും കൊടുക്കരുത്.`;
  }
  const head = reset ? `Hi ${first}, your XS Salon password for ${salon} has been changed. Your new login:` : `Hi ${first}, you have been added to ${salon} on XS Salon. Your login:`;
  return `${head}\n\nOpen: ${url}\nUsername: ${c.username}\nPassword: ${c.password}\n\nPlease don’t share this password.`;
}
