import { useLang } from '../lib/view';

/** English or Malayalam. One setting for the whole app, kept on this phone or computer. */
export function LangSwitch() {
  const [lang, setLang] = useLang();
  return (
    <div className="ez-lang" role="group" aria-label="English / മലയാളം">
      <button type="button" aria-pressed={lang === 'en'} onClick={() => setLang('en')}>English</button>
      <button type="button" lang="ml" aria-pressed={lang === 'ml'} onClick={() => setLang('ml')}>മലയാളം</button>
    </div>
  );
}
