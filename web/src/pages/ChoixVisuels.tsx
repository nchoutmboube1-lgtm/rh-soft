import { useTranslation } from 'react-i18next';
import { libelle } from '../ui';

/** Cartes de choix partagées par l'assistant d'installation et les paramètres. */
export const APERCU_THEMES: Record<string, { nav: string; barre: string; ligne: string }> = {
  corporate: { nav: '#0f2a4a', barre: '#0b7a52', ligne: '#e3e8ef' },
  clair: { nav: '#f6f6f9', barre: '#4f46e5', ligne: '#e7e8ec' },
  vif: { nav: '#0e6b45', barre: '#f5c518', ligne: '#e3ebe7' },
};
const DRAPEAUX: Record<string, string[]> = {
  CM: ['#007a5e', '#ce1126', '#fcd116'], SN: ['#00853f', '#fdef42', '#e31b23'], CI: ['#f77f00', '#ffffff', '#009e60'], GA: ['#009e60', '#fcd116', '#3a75c4'],
};

export function ChoixTheme({ valeur, onChange }: { valeur: string; onChange: (v: string) => void }) {
  const { t } = useTranslation();
  return (
    <div className="choix trois" role="radiogroup" aria-label={t('inst.theme')}>
      {Object.entries(APERCU_THEMES).map(([k, c]) => (
        <button type="button" key={k} role="radio" aria-checked={valeur === k} className={`opt${valeur === k ? ' sel' : ''}`} onClick={() => onChange(k)}>
          <span className="mini-theme"><i style={{ background: c.nav }} /><em><u style={{ background: c.barre, width: '40%' }} /><u style={{ background: c.ligne }} /><u style={{ background: c.ligne, width: '70%' }} /></em></span>
          <b>{t(`themes.${k}`)}</b><span>{t(`inst.themeDesc.${k}`)}</span>
        </button>
      ))}
    </div>
  );
}

export function ChoixLangueDefaut({ valeur, onChange }: { valeur: string; onChange: (v: string) => void }) {
  const { t } = useTranslation();
  const l: Record<string, [string, string]> = { fr: ['Français', "Langue de l'entreprise et des bulletins"], en: ['English', 'Company and payslip language'], es: ['Español', 'Idioma de la empresa y de las nóminas'] };
  return (
    <div className="choix trois" role="radiogroup" aria-label={t('inst.langue')}>
      {Object.entries(l).map(([k, [nom, desc]]) => (
        <button type="button" key={k} role="radio" aria-checked={valeur === k} className={`opt${valeur === k ? ' sel' : ''}`} onClick={() => onChange(k)}><b>{nom}</b><span>{desc}</span></button>
      ))}
    </div>
  );
}

export function ChoixPays({ pays, valeur, onChange, lecture }: { pays: any[]; valeur: string; onChange?: (v: string) => void; lecture?: boolean }) {
  const { t, i18n } = useTranslation();
  return (
    <div className="choix" role="radiogroup" aria-label={t('inst.pays')}>
      {pays.map((p) => (
        <button type="button" key={p.code} role="radio" aria-checked={valeur === p.code} disabled={!p.disponible || (lecture && valeur !== p.code)}
          className={`opt${valeur === p.code ? ' sel' : ''}`} onClick={() => onChange?.(p.code)}>
          <span className="drapeau">{(DRAPEAUX[p.code] ?? ['#ccc', '#eee', '#ccc']).map((c, i) => <i key={i} style={{ background: c }} />)}</span>
          <b>{libelle(p.nom, i18n.language)}</b>
          <span>{p.devise} · {p.disponible ? t('inst.pack', { v: p.pack }) : t('inst.packAVenir')}</span>
        </button>
      ))}
    </div>
  );
}

export function DetailPack({ p }: { p: any }) {
  const { t, i18n } = useTranslation();
  if (!p?.disponible) return null;
  return (
    <div className="card">
      <h3>{t('inst.packTitre', { pays: libelle(p.nom, i18n.language), v: p.pack })}<span className="pastille vert">✓ {t('inst.testsValides')}</span></h3>
      <div className="pack">
        <div><b>{t('inst.cotisations')}</b><span>{p.cotisations}</span></div>
        <div><b>{t('inst.impots')}</b><span>{p.impots}</span></div>
        <div><b>{t('inst.declarations')}</b><span>{p.declarations}</span></div>
      </div>
    </div>
  );
}
