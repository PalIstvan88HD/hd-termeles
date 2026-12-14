'use client';
import { useEffect, useState } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { readThemeChoice, resolveTheme, THEME_KEY, type ThemeChoice } from '../lib/theme';

const options = [
  ['auto', 'Automatikus', Monitor],
  ['light', 'Fényes', Sun],
  ['dark', 'Sötét', Moon],
] as const;

export default function ThemePicker() {
  const [choice, setChoice] = useState<ThemeChoice>('auto');
  useEffect(() => setChoice(readThemeChoice()), []);
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => document.documentElement.setAttribute('data-theme', resolveTheme(choice, media.matches));
    apply();
    // Automatikus módban a rendszer váltását azonnal követi.
    if (choice !== 'auto') return;
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [choice]);
  function pick(next: ThemeChoice) {
    setChoice(next);
    try {
      if (next === 'auto') localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, next);
    } catch {
      // privát ablakban nem menthető; a választás a munkamenet végéig él
    }
  }
  return (
    <div className="theme-picker" role="radiogroup" aria-label="Megjelenés">
      {options.map(([key, label, Icon]) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={choice === key}
          title={key === 'auto' ? 'Automatikus: a Windows beállítását követi' : label + ' megjelenés'}
          onClick={() => pick(key)}
        >
          <Icon size={14} />
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}
