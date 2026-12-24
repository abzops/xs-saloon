// The chosen language for the screens whose words are written in English in the code.
// tr('Add client') gives the Malayalam from ml.ts when Malayalam is chosen. A page calls useLang() once, so it
// is drawn again when the language changes. A phrase that is missing in ml.ts does not compile.
import { errorMessage } from './errors';
import { ML } from './ml';
import { problemMl } from './problems';
import { useLang } from './view';

export type Phrase = keyof typeof ML;
const fill = (s: string, v: (string | number)[]) => v.reduce<string>((a, x, i) => a.replaceAll(`{${i}}`, String(x)), s);

/** {0}, {1} are filled in by the caller. */
export const tr = (text: Phrase, ...v: (string | number)[]) => fill(useLang.now() === 'ml' ? ML[text] : text, v);
/** For a word that comes from a list or the database. An unknown one is shown as it is. */
export const trx = (text: string) => (useLang.now() === 'ml' ? (ML as Record<string, string>)[text] ?? text : text);
/** One or many: count(2, '{0} bill', '{0} bills'). */
export const count = (n: number, one: Phrase, many: Phrase) => tr(n === 1 ? one : many, n);
/** What went wrong, in the chosen language. */
export const sayError = (e: unknown) => { const m = errorMessage(e); return useLang.now() === 'ml' ? problemMl(m) : m; };
