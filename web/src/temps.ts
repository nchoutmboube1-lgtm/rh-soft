/** Outils de dates partagés par les écrans congés, temps et présence (dates ISO AAAA-MM-JJ, sans fuseau). */
const LOC: Record<string, string> = { fr: 'fr-FR', en: 'en-GB', es: 'es-ES' };
export const loc = (l: string) => LOC[l] ?? 'fr-FR';
export const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const versDate = (s: string) => new Date(String(s).slice(0, 10) + 'T00:00:00');
export const ajouterJours = (s: string, n: number) => { const d = versDate(s); d.setDate(d.getDate() + n); return iso(d); };
export const aujourdhui = () => iso(new Date());
export const lundiDe = (s: string = aujourdhui()) => { const d = versDate(s); const j = (d.getDay() + 6) % 7; d.setDate(d.getDate() - j); return iso(d); };
/** « Lun 30 » */
export const jourCourt = (s: string, l: string) => {
  const d = versDate(s);
  const n = new Intl.DateTimeFormat(loc(l), { weekday: 'short' }).format(d).replace('.', '');
  return `${n.charAt(0).toUpperCase()}${n.slice(1)} ${d.getDate()}`;
};
/** « 30 novembre » / « 30 novembre 2026 » */
export const jourMois = (s: string, l: string, annee = false) => new Intl.DateTimeFormat(loc(l), { day: 'numeric', month: 'long', ...(annee ? { year: 'numeric' } : {}) }).format(versDate(s));
export const nombre = (n: number | string | null | undefined, l: string, dec = 1) => new Intl.NumberFormat(loc(l), { maximumFractionDigits: dec }).format(Number(n ?? 0));
/** « il y a 10 min », « 9 h 00 », « hier », « 03/12 » */
export const quand = (isoDateHeure: string, l: string, t: (k: string, o?: any) => string) => {
  const d = new Date(isoDateHeure);
  const min = Math.round((Date.now() - d.getTime()) / 60000);
  if (min < 1) return t('nt.aLinstant');
  if (min < 60) return t('nt.ilYaMin', { n: min });
  const auj = new Date(); auj.setHours(0, 0, 0, 0);
  if (d >= auj) return new Intl.DateTimeFormat(loc(l), { hour: '2-digit', minute: '2-digit' }).format(d);
  const hier = new Date(auj); hier.setDate(hier.getDate() - 1);
  if (d >= hier) return t('nt.hier');
  return new Intl.DateTimeFormat(loc(l), { day: '2-digit', month: '2-digit' }).format(d);
};

const court = (s: string, l: string) => new Intl.DateTimeFormat(loc(l), { day: 'numeric', month: 'short' }).format(versDate(s));
/** Met en forme le résumé structuré d'une demande (congé : type|début|fin|jours ; feuille : semaine|total|sup). */
export function resumeDemande(type: string, resume: string | null | undefined, t: (k: string, o?: any) => string, l: string): string {
  if (!resume) return '';
  const p = resume.split('|');
  if (p.length < 3) return resume;
  if (type === 'conge') return `${t(`cg.types.${p[0]}`)} · ${court(p[1], l)} → ${court(p[2], l)} · ${nombre(p[3], l)} ${t('cg.j')}`;
  return t(Number(p[2]) > 0 ? 'ft.resumeSup' : 'ft.resume', { semaine: court(p[0], l), total: nombre(p[1], l, 2), sup: nombre(p[2], l, 2) });
}
