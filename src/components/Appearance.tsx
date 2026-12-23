import { Monitor, Moon, Sun } from 'lucide-react';
import { useTheme, type ThemePref } from '../lib/theme';
import { useMenuWords } from '../features/easy/words';
import { Segmented } from './ui';

const PREFS: ThemePref[] = ['system', 'light', 'dark'];
const NEXT: Record<ThemePref, ThemePref> = { system: 'light', light: 'dark', dark: 'system' };

/** Auto / Light / Dark switch, for sheets and settings. */
export function AppearanceControl() {
  const [theme, setTheme] = useTheme();
  const w = useMenuWords();
  return <Segmented label={w.look} value={theme} options={PREFS.map((value) => ({ value, label: w.looks[value] }))} onChange={setTheme} />;
}

/** Sidebar button: one tap cycles Auto → Light → Dark. */
export function AppearanceButton({ className }: { className?: string }) {
  const [theme, setTheme] = useTheme();
  const w = useMenuWords();
  const Icon = theme === 'dark' ? Moon : theme === 'light' ? Sun : Monitor;
  return (
    <button
      type="button"
      className={className}
      onClick={() => setTheme(NEXT[theme])}
      title={`${w.look}: ${w.looks[theme]}`}
      aria-label={`${w.look}: ${w.looks[theme]}`}
    >
      <Icon size={20} strokeWidth={1.9} /> <span className="nav-label">{w.look}<span className="nav-value">{w.looks[theme]}</span></span>
    </button>
  );
}
