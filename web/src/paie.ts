/** Outils partagés des écrans de paie. */
export const TON_TYPE: Record<string, 'vert' | 'ambre' | 'bleu'> = { gain: 'vert', retenue: 'ambre', patronale: 'bleu' };

export const moisCourant = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

export const nomMois = (periode: string, lang: string) => {
  const [a, m] = periode.split('-').map(Number);
  const s = new Intl.DateTimeFormat(({ fr: 'fr-FR', en: 'en-GB', es: 'es-ES' } as any)[lang] ?? 'fr-FR', { month: 'long', year: 'numeric' }).format(new Date(a, m - 1, 1));
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export const montant = (n: number | null | undefined, lang: string) =>
  n === null || n === undefined ? '' : new Intl.NumberFormat(({ fr: 'fr-FR', en: 'en-GB', es: 'es-ES' } as any)[lang] ?? 'fr-FR', { maximumFractionDigits: 0 }).format(n);

/** Taux affiché sur le bulletin selon l'unité de la rubrique. */
export const tauxAffiche = (l: { taux: number | null; unite: string | null }, lang: string, t: (k: string) => string) => {
  if (l.unite === 'bareme') return t('pa.bareme');
  if (l.taux === null || l.taux === undefined) return '';
  const nf = (n: number, d: number) => new Intl.NumberFormat(({ fr: 'fr-FR', en: 'en-GB', es: 'es-ES' } as any)[lang] ?? 'fr-FR', { maximumFractionDigits: d }).format(n);
  if (l.unite === '%') return `${nf(l.taux * 100, 2)} %`;
  if (l.unite === 'j') return `${nf(l.taux, 1)} ${t('cg.j')}`;
  if (l.unite === 'h') return `${nf(l.taux, 2)} h`;
  return '';
};
