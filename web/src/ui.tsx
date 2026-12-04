import { type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ErreurApi } from './api';

export function Champ({ label, children }: { label: string; children: ReactNode }) {
  return <div className="field"><label>{label}</label>{children}</div>;
}

export function MessageErreur({ erreur }: { erreur: unknown }) {
  const { t, i18n } = useTranslation();
  if (!erreur) return null;
  if (erreur instanceof ErreurApi) {
    if (erreur.champs) return <div className="erreur" role="alert">{Object.values(erreur.champs).flat().join(' ')}</div>;
    const cle = `erreurs.${erreur.code}`;
    return <div className="erreur" role="alert">{i18n.exists(cle) ? t(cle) : t('app.erreur')}</div>;
  }
  return <div className="erreur" role="alert">{t('app.erreur')}</div>;
}

export function Tableau({ children }: { children: ReactNode }) { return <div className="tablewrap"><table>{children}</table></div>; }

/** Libellé multilingue stocké en JSON {fr,en,es}. */
export function libelle(v: Record<string, string> | string | null | undefined, lang: string): string {
  if (!v) return '';
  if (typeof v === 'string') return v;
  return v[lang] ?? v.fr ?? Object.values(v)[0] ?? '';
}

export const argent = (n: number | string | null | undefined, lang: string, devise = 'XAF') =>
  n === null || n === undefined || n === '' ? '' : new Intl.NumberFormat(({ fr: 'fr-FR', en: 'en-GB', es: 'es-ES' } as any)[lang] ?? 'fr-FR', { style: 'currency', currency: devise, maximumFractionDigits: 0 }).format(Number(n));

export const dateLocale = (d: string | null | undefined, lang: string) =>
  d ? new Intl.DateTimeFormat(({ fr: 'fr-FR', en: 'en-GB', es: 'es-ES' } as any)[lang] ?? 'fr-FR').format(new Date(d)) : '';

/* ---------- Cadre applicatif ---------- */
const ICONES: Record<string, string> = {
  home: 'M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M22 21v-2a4 4 0 0 0-3-3.9 M16 3.1a4 4 0 0 1 0 7.8',
  user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
  bell: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9 M10.3 21a1.9 1.9 0 0 0 3.4 0',
  chart: 'M3 3v18h18 M7 15l4-4 3 3 5-6',
  doc: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z M14 3v5h5 M9 13h6 M9 17h6',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18 M12 7v5l3 2',
  calendar: 'M4 6h16v14H4z M4 10h16 M8 3v4 M16 3v4',
  clipboard: 'M9 4h6v3H9z M7 5H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-1 M9 13l2 2 4-4',
  id: 'M3 5h18v14H3z M8 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4 M5 17c.5-2 2-3 3-3s2.5 1 3 3 M14 9h4 M14 13h4',
  wallet: 'M3 7a2 2 0 0 1 2-2h13v4 M3 7v11a2 2 0 0 0 2 2h14a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1H5a2 2 0 0 1-2-2 M16 14h2',
  calc: 'M5 3h14v18H5z M8 7h8 M8 12h2 M14 12h2 M8 16h2 M14 16h2',
  sigma: 'M18 5H6l6 7-6 7h12',
  flow: 'M5 4h4v4H5z M15 16h4v4h-4z M7 8v4a3 3 0 0 0 3 3h5',
  sitemap: 'M10 3h4v5h-4z M3 16h4v5H3z M10 16h4v5h-4z M17 16h4v5h-4z M12 8v4 M5 16v-4h14v4',
  lock: 'M5 11h14v10H5z M8 11V7a4 4 0 0 1 8 0v4',
  list: 'M8 6h13 M8 12h13 M8 18h13 M3 6h.01 M3 12h.01 M3 18h.01',
  swap: 'M17 3l4 4-4 4 M3 7h18 M7 21l-4-4 4-4 M21 17H3',
  sliders: 'M4 6h10 M18 6h2 M4 12h2 M10 12h10 M4 18h12 M14 4v4 M8 10v4 M16 16v4',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16 M21 21l-4.3-4.3',
  plus: 'M12 5v14 M5 12h14',
  download: 'M12 3v12 M7 10l5 5 5-5 M4 21h16',
  building: 'M4 21V4h10v17 M14 9h6v12 M8 8h2 M8 12h2 M8 16h2',
};
export function Icone({ nom, taille = 18 }: { nom: string; taille?: number }) {
  return <svg className="ic" width={taille} height={taille} viewBox="0 0 24 24" aria-hidden="true">{(ICONES[nom] ?? ICONES.doc).split(' M').map((d, i) => <path key={i} d={(i ? 'M' : '') + d} />)}</svg>;
}

const COULEURS_AVATAR = [['#dbe6f7', '#1f3a66'], ['#e3f2ea', '#1b5e3f'], ['#fdf0dc', '#8a4f0a'], ['#ece6fb', '#4a2f9c'], ['#fbe5e3', '#9b2f24'], ['#e1f1f4', '#1a5a68']];
export function initiales(nom?: string, prenoms?: string) {
  return ((prenoms?.[0] ?? '') + (nom?.[0] ?? '')).toUpperCase() || '·';
}
export function Avatar({ nom, prenoms, grand }: { nom?: string; prenoms?: string; grand?: boolean }) {
  const h = [...(nom ?? '') + (prenoms ?? '')].reduce((a, c) => a + c.charCodeAt(0), 0);
  const [bg, fg] = COULEURS_AVATAR[h % COULEURS_AVATAR.length];
  return <span className={`avatar${grand ? ' grand' : ''}`} style={{ background: bg, color: fg }} aria-hidden="true">{initiales(nom, prenoms)}</span>;
}

export function Pastille({ ton = 'vert', children }: { ton?: 'vert' | 'ambre' | 'bleu' | 'rouge' | 'gris'; children: ReactNode }) {
  return <span className={`pastille ${ton}`}>{children}</span>;
}

export function Entete({ titre, sous, children }: { titre: ReactNode; sous?: ReactNode; children?: ReactNode }) {
  return (
    <div className="head">
      <div><h1>{titre}</h1>{sous && <p>{sous}</p>}</div>
      {children && <div className="head-actions">{children}</div>}
    </div>
  );
}

export const dateCourte = (iso: string | null | undefined, lang: string) =>
  iso ? new Intl.DateTimeFormat(({ fr: 'fr-FR', en: 'en-GB', es: 'es-ES' } as any)[lang] ?? 'fr-FR', { day: 'numeric', month: 'short' }).format(new Date(iso + 'T00:00:00')) : '';
export const moisAnnee = (iso: string | null | undefined, lang: string) =>
  iso ? new Intl.DateTimeFormat(({ fr: 'fr-FR', en: 'en-GB', es: 'es-ES' } as any)[lang] ?? 'fr-FR', { month: '2-digit', year: 'numeric' }).format(new Date(iso + 'T00:00:00')) : '';
