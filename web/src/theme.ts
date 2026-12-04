import '@shared/theme/tokens.css';

export const THEMES = ['corporate', 'clair', 'vif'] as const;
export type Theme = (typeof THEMES)[number];
export type Mode = 'light' | 'dark';

const lire = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const ecrire = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* ignoré */ } };

export function appliquer(theme: Theme, mode: Mode) {
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.mode = mode;
  ecrire('theme', theme); ecrire('mode', mode);
}

export function initTheme() {
  const t = lire('theme') as Theme | null;
  const m = lire('mode') as Mode | null;
  const sombre = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  appliquer(t && THEMES.includes(t) ? t : 'corporate', m ?? (sombre ? 'dark' : 'light'));
}

export const themeCourant = () => (document.documentElement.dataset.theme as Theme) ?? 'corporate';
export const modeCourant = () => (document.documentElement.dataset.mode as Mode) ?? 'light';
