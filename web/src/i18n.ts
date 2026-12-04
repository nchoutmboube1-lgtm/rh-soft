import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import fr from '@shared/i18n/fr.json';
import en from '@shared/i18n/en.json';
import es from '@shared/i18n/es.json';

export const LANGUES = ['fr', 'en', 'es'] as const;
export type Langue = (typeof LANGUES)[number];

const stockee = (() => { try { return localStorage.getItem('langue'); } catch { return null; } })();

i18n.use(initReactI18next).init({
  resources: { fr: { translation: fr }, en: { translation: en }, es: { translation: es } },
  lng: (LANGUES as readonly string[]).includes(stockee ?? '') ? (stockee as string) : 'fr',
  fallbackLng: 'fr',
  interpolation: { escapeValue: false },
});

export function changerLangue(l: Langue) {
  i18n.changeLanguage(l);
  document.documentElement.lang = l;
  try { localStorage.setItem('langue', l); } catch { /* stockage indisponible */ }
}

/** Dates et nombres selon la langue (aucun format en dur). */
export const localeDe = (l: string) => ({ fr: 'fr-FR', en: 'en-GB', es: 'es-ES' } as Record<string, string>)[l] ?? 'fr-FR';
export default i18n;
