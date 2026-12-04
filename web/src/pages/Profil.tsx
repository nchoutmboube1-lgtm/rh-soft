import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation } from '@tanstack/react-query';
import { put } from '../api';
import { useAuth } from '../auth';
import { LANGUES, changerLangue, type Langue } from '../i18n';
import { THEMES, appliquer, modeCourant, themeCourant, type Mode, type Theme } from '../theme';
import { Champ, Entete, MessageErreur } from '../ui';

const lire = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const ecrire = (k: string, v: string | null) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* */ } };

/** Profil de l'utilisateur connecté : langue, apparence, mot de passe. */
export default function Profil() {
  const { t, i18n } = useTranslation();
  const { moi } = useAuth();
  const [mdp, setMdp] = useState({ ancien: '', nouveau: '', nouveau_confirmation: '' });
  const [voir, setVoir] = useState(false);
  const [ok, setOk] = useState(false);
  const [theme, setTheme] = useState<string>(lire('theme_perso') ?? '');
  const [mode, setMode] = useState<Mode>(modeCourant());
  const changer = useMutation({
    mutationFn: () => put('/auth/mot-de-passe', mdp),
    onSuccess: () => { setOk(true); setMdp({ ancien: '', nouveau: '', nouveau_confirmation: '' }); },
  });
  const langue = (l: Langue) => { changerLangue(l); void put('/auth/preferences', { langue: l }).catch(() => {}); };
  const choisirTheme = (v: string) => {
    setTheme(v); ecrire('theme_perso', v || null);
    const th = (v || (document.documentElement.dataset.themeEntreprise ?? 'corporate')) as Theme; // vide : thème de l'entreprise
    appliquer(th, mode);
  };
  const choisirMode = (m: Mode) => { setMode(m); appliquer(themeCourant(), m); };
  const regles = [
    [mdp.nouveau.length >= 12, t('profil.r12')],
    [/[a-zA-Z]/.test(mdp.nouveau) && /\d/.test(mdp.nouveau), t('profil.rLettresChiffres')],
    [mdp.nouveau !== '' && mdp.nouveau === mdp.nouveau_confirmation, t('profil.rIdentiques')],
  ] as const;
  return (
    <>
      <Entete titre={t('profil.titre')} sous={moi?.utilisateur.email} />
      <div className="g2 egal">
        <div className="card">
          <h3>{t('profil.preferences')}</h3>
          <div className="grille-form">
            <Champ label={t('app.langue')}>
              <select value={i18n.language} onChange={(e) => langue(e.target.value as Langue)}>{LANGUES.map((l) => <option key={l} value={l}>{({ fr: 'Français', en: 'English', es: 'Español' })[l]}</option>)}</select>
            </Champ>
            <Champ label={t('app.mode')}>
              <select value={mode} onChange={(e) => choisirMode(e.target.value as Mode)}><option value="light">{t('app.clair')}</option><option value="dark">{t('app.sombre')}</option></select>
            </Champ>
            <div className="pleine">
              <Champ label={t('app.theme')}>
                <select value={theme} onChange={(e) => choisirTheme(e.target.value)}>
                  <option value="">{t('profil.themeEntreprise')}</option>
                  {THEMES.map((x) => <option key={x} value={x}>{t(`themes.${x}`)}</option>)}
                </select>
              </Champ>
            </div>
          </div>
          <p className="note">{t('profil.themeAide')}</p>
        </div>
        <form className="card" onSubmit={(e: FormEvent) => { e.preventDefault(); setOk(false); changer.mutate(); }}>
          <h3>{t('profil.mdp')}</h3>
          <div className="grille-form">
            <div className="pleine"><Champ label={t('profil.ancien')}><input type={voir ? 'text' : 'password'} required autoComplete="current-password" value={mdp.ancien} onChange={(e) => setMdp({ ...mdp, ancien: e.target.value })} /></Champ></div>
            <Champ label={t('profil.nouveau')}><input type={voir ? 'text' : 'password'} required autoComplete="new-password" value={mdp.nouveau} onChange={(e) => setMdp({ ...mdp, nouveau: e.target.value })} /></Champ>
            <Champ label={t('profil.confirmation')}><input type={voir ? 'text' : 'password'} required autoComplete="new-password" value={mdp.nouveau_confirmation} onChange={(e) => setMdp({ ...mdp, nouveau_confirmation: e.target.value })} /></Champ>
          </div>
          <ul className="regles">{regles.map(([v, l]) => <li key={l} className={v ? 'ok' : ''}>{v ? '✓' : '·'} {l}</li>)}</ul>
          <label className="case"><input type="checkbox" checked={voir} onChange={(e) => setVoir(e.target.checked)} /> {t('profil.afficher')}</label>
          <MessageErreur erreur={changer.error} />
          {ok && <div className="succes" role="status">{t('profil.mdpOk')}</div>}
          <div className="modale-pied"><button className="btn primary" disabled={changer.isPending || !regles.every(([v]) => v)}>{t('profil.changer')}</button></div>
        </form>
      </div>
    </>
  );
}
