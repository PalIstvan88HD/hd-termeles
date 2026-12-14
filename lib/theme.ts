// Megjelenési téma: automatikus (a Windows / böngésző beállítását követi), világos vagy sötét.
// A választás gépenként, a böngésző helyi tárában marad meg. Az üzemi TV-nézet mindig a saját megjelenését használja.
export type ThemeChoice = 'auto' | 'light' | 'dark';
export const THEME_KEY = 'hd-theme';

export function resolveTheme(choice: ThemeChoice, systemDark: boolean): 'light' | 'dark' {
  return choice === 'dark' || (choice === 'auto' && systemDark) ? 'dark' : 'light';
}
export function readThemeChoice(): ThemeChoice {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === 'light' || v === 'dark' ? v : 'auto';
  } catch {
    return 'auto';
  }
}

/** Az első kirajzolás előtt fut (layout <head>), így nincs világos villanás sötét témában. */
export const themeBootScript = `(function(){try{if(location.pathname.indexOf('/tv')===0)return;var c=localStorage.getItem('${THEME_KEY}');var d=c==='dark'||(c!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.setAttribute('data-theme',d?'dark':'light');}catch(e){}})();`;
