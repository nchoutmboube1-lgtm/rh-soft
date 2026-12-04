import { Navigate, NavLink, Route, Routes, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { useAuth, type Moi } from './auth';
import { LANGUES, changerLangue, type Langue } from './i18n';
import { THEMES, appliquer, modeCourant, themeCourant, type Mode, type Theme } from './theme';
import { get, setEntrepriseActive } from './api';
import { Avatar, Icone } from './ui';
import { BIENTOT, MENU } from './modules';
import Connexion from './pages/Connexion';
import Accueil from './pages/Accueil';
import Organisation from './pages/Organisation';
import Employes from './pages/Employes';
import EmployeFiche from './pages/EmployeFiche';
import Alertes from './pages/Alertes';
import Acces from './pages/Acces';
import Audit from './pages/Audit';
import Entreprises from './pages/Entreprises';
import Bientot from './pages/Bientot';

const memoriser = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* sans stockage */ } };
const lire = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };

function Preferences({ themeEntreprise }: { themeEntreprise?: string }) {
  const { t, i18n } = useTranslation();
  const [theme, setTheme] = useState<Theme>(themeCourant());
  const [mode, setMode] = useState<Mode>(modeCourant());
  // Le thème de l'entreprise s'applique tant que l'utilisateur n'a pas fait son propre choix.
  useEffect(() => {
    if (themeEntreprise && !lire('theme_perso') && (THEMES as readonly string[]).includes(themeEntreprise)) {
      setTheme(themeEntreprise as Theme); appliquer(themeEntreprise as Theme, modeCourant());
    }
  }, [themeEntreprise]);
  const maj = (th: Theme, m: Mode) => { setTheme(th); setMode(m); appliquer(th, m); memoriser('theme_perso', '1'); };
  return (
    <>
      <select aria-label={t('app.langue')} value={i18n.language} onChange={(e) => changerLangue(e.target.value as Langue)}>
        {LANGUES.map((l) => <option key={l} value={l}>{l.toUpperCase()}</option>)}
      </select>
      <select aria-label={t('app.theme')} value={theme} onChange={(e) => maj(e.target.value as Theme, mode)}>
        {THEMES.map((x) => <option key={x} value={x}>{t(`themes.${x}`)}</option>)}
      </select>
      <select aria-label={t('app.mode')} value={mode} onChange={(e) => maj(theme, e.target.value as Mode)}>
        <option value="light">{t('app.clair')}</option>
        <option value="dark">{t('app.sombre')}</option>
      </select>
    </>
  );
}

function ChoixEntreprise({ valeur, onChange }: { valeur: string; onChange: (c: string) => void }) {
  const { data } = useQuery({ queryKey: ['entreprises'], queryFn: () => get<any[]>('/plateforme/entreprises') });
  return (
    <select aria-label="entreprise" value={valeur} onChange={(e) => onChange(e.target.value)}>
      <option value="">—</option>
      {(data ?? []).map((e) => <option key={e.id} value={e.code}>{e.raison_sociale}</option>)}
    </select>
  );
}

export default function App() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { moi, chargement, peut, estSuperAdmin, sortir } = useAuth();
  const [recherche, setRecherche] = useState('');
  // L'entreprise choisie par le super-administrateur survit au rechargement de la page.
  const [entreprise, setEntreprise] = useState(() => {
    let v = '';
    try { v = sessionStorage.getItem('entreprise') ?? ''; } catch { /* ignoré */ }
    setEntrepriseActive(v || null);
    return v;
  });
  useEffect(() => {
    setEntrepriseActive(entreprise || null);
    try { entreprise ? sessionStorage.setItem('entreprise', entreprise) : sessionStorage.removeItem('entreprise'); } catch { /* ignoré */ }
  }, [entreprise]);
  const lie = !estSuperAdmin || entreprise !== ''; // les modules métier exigent une entreprise
  const ctx = useQuery({ queryKey: ['moi', entreprise], queryFn: () => get<Moi & { entreprise: any }>('/auth/moi'), enabled: !!moi && lie });
  const ent = ctx.data?.entreprise ?? (moi as any)?.entreprise ?? null;
  const empMoi = useQuery({ queryKey: ['moi-emp', moi?.utilisateur.employe_id], queryFn: () => get<any>(`/employes/${moi!.utilisateur.employe_id}`), enabled: !!moi?.utilisateur.employe_id && lie, retry: false });
  const moi_emp = empMoi.data ?? null;

  if (chargement) return <div className="centre">{t('app.chargement')}</div>;
  if (!moi) return <Routes><Route path="*" element={<Connexion />} /></Routes>;

  const visible = (e: { module?: string; bientot?: number; cle: string }) => (e.cle === 'accueil' ? true : lie && (e.bientot ? true : peut(e.module!)));
  const lancer = (ev: FormEvent) => { ev.preventDefault(); navigate(`/employes?q=${encodeURIComponent(recherche)}`); };
  const nomEntreprise = ent?.raison_sociale ?? t('app.nom');
  const roleCode = moi.roles[0];
  const roleNom = i18n.exists(`roleNoms.${roleCode}`) ? t(`roleNoms.${roleCode}`) : roleCode;
  const nomAffiche = moi_emp ? `${moi_emp.prenoms} ${moi_emp.nom}` : moi.utilisateur.email.split('@')[0];

  return (
    <div className="shell" key={entreprise}>
      <nav className="side" aria-label="navigation">
        <div className="brand">
          {ent?.logo ? <img src={ent.logo} alt="" className="brand-logo" /> : <i>{(ent?.sigle || nomEntreprise).slice(0, 2).toUpperCase()}</i>}
          <span>{nomEntreprise}<small>RH Soft</small></span>
        </div>
        {estSuperAdmin && (
          <>
            <div className="grp">{t('nav.g_plateforme')}</div>
            <NavLink to="/entreprises" className={({ isActive }) => (isActive ? 'actif' : '')}><Icone nom="building" />{t('nav.entreprises')}</NavLink>
          </>
        )}
        {MENU.map((g) => {
          const items = g.entrees.filter(visible);
          if (!items.length) return null;
          return (
            <div key={g.groupe} className="groupe">
              <div className="grp">{t(`nav.${g.groupe}`)}</div>
              {items.map((e) => (
                <NavLink key={e.cle} to={e.chemin} end={e.chemin === '/'} className={({ isActive }) => (isActive ? 'actif' : '') + (e.bientot ? ' bientot' : '')}>
                  <Icone nom={e.icone} />{t(`nav.${e.cle}`)}
                  {e.bientot && <span className="tag">{t('nav.bientot')}</span>}
                </NavLink>
              ))}
            </div>
          );
        })}
        <div className="me">
          <Avatar nom={moi_emp?.nom ?? moi.utilisateur.email} prenoms={moi_emp?.prenoms ?? moi.utilisateur.email.split('@')[0]} />
          <div><strong>{nomAffiche}</strong><span>{roleNom}</span></div>
        </div>
      </nav>
      <div className="main">
        <header className="top">
          <form className="search" onSubmit={lancer} role="search">
            <Icone nom="search" taille={16} />
            <input type="search" aria-label={t('app.rechercher')} placeholder={t('tb.rechercher')} value={recherche} onChange={(e) => setRecherche(e.target.value)} />
          </form>
          <span className="qui" />
          {ent && <span className="pill"><i />{ent.pays_code} · {ent.devise}</span>}
          {estSuperAdmin && <ChoixEntreprise valeur={entreprise} onChange={setEntreprise} />}
          <Preferences themeEntreprise={ent?.theme} />
          <span className="cloche" title={t('tb.notifications')} aria-label={t('tb.notifications')}><Icone nom="bell" /></span>
          <button onClick={() => { setEntreprise(''); void sortir(); }}>{t('app.deconnexion')}</button>
        </header>
        <main className="content">
          <Routes>
            <Route path="/" element={<Accueil lie={lie} ent={ent} />} />
            {estSuperAdmin && <Route path="/entreprises" element={<Entreprises />} />}
            {lie && peut('organisation') && <Route path="/organisation" element={<Organisation />} />}
            {lie && peut('employes') && <Route path="/employes" element={<Employes />} />}
            {lie && peut('employes') && <Route path="/employes/:id" element={<EmployeFiche />} />}
            {lie && peut('contrats') && <Route path="/contrats" element={<Alertes />} />}
            {lie && peut('acces') && <Route path="/acces" element={<Acces />} />}
            {lie && peut('audit') && <Route path="/audit" element={<Audit />} />}
            {lie && BIENTOT.map((e) => <Route key={e.cle} path={e.chemin} element={<Bientot cle={e.cle} />} />)}
            <Route path="/alertes" element={<Navigate to="/contrats" replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}
