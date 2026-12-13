import { getSetting, setSetting } from '../storage/db';
import { DEFAULT_THEME, isThemeId, THEMES, type Theme, type ThemeId } from './themes';

export { THEMES, THEME_IDS, type Theme, type ThemeId } from './themes';

let current: Theme = THEMES[DEFAULT_THEME];
const listeners = new Set<(t: Theme) => void>();

export const currentTheme = (): Theme => current;

/** Puts the theme on the page: CSS variables follow `data-theme`. */
function apply(t: Theme) {
  current = t;
  document.documentElement.dataset.theme = t.id;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', t.chrome);
  listeners.forEach((f) => f(t));
}

/** Loads the saved theme; call before showing the first screen. */
export async function loadTheme(): Promise<void> {
  const saved = await getSetting<unknown>('theme', DEFAULT_THEME);
  apply(THEMES[isThemeId(saved) ? saved : DEFAULT_THEME]);
}

export async function setTheme(id: ThemeId): Promise<void> {
  apply(THEMES[id]);
  await setSetting('theme', id);
}

/** Calls `f` on every theme change; returns the unsubscribe function. */
export function onThemeChange(f: (t: Theme) => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}
