import { Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useAuth, type Moi } from './auth';
import { LANGUES, changerLangue, type Langue } from './i18n';
import { THEMES, appliquer, modeCourant, type Mode, type Theme } from './theme';
import { get, put, setEntrepriseActive } from './api';
import { Avatar, Icone, libelle } from './ui';
import { BIENTOT, MENU } from './modules';
import Connexion from './pages/Connexion';
import Accueil from './pages/Accueil';
import Organisation from './pages/Organisation';
import Employes from './pages/Employes';
import EmployeFiche from './pages/EmployeFiche';
import Contrats from './pages/Contrats';
import ContratFiche from './pages/ContratFiche';
import Acces from './pages/Acces';
import Audit from './pages/Audit';
import Entreprises from './pages/Entreprises';
import Parametres from './pages/Parametres';
import Profil from './pages/Profil';
import Bientot from './pages/Bientot';
import Paie from './pages/Paie';
import BulletinVue from './pages/BulletinVue';
import Simulation from './pages/Simulation';
import Rapports from './pages/Rapports';
import Recrutement from './pages/Recrutement';
import Formations from './pages/Formations';
import Evaluations, { EvaluationForm } from './pages/Evaluations';
import Rubriques from './pages/Rubriques';
import Documents from './pages/Documents';
import Competences, { CvPage } from './pages/Cv';
import Imports from './pages/Imports';
import Conges from './pages/Conges';
import FeuillesTemps from './pages/FeuillesTemps';
import Presence from './pages/Presence';
import Circuits from './pages/Circuits';
import Equipe from './pages/Equipe';
import Espace from './pages/Espace';
import Notifications from './pages/Notifications';
import type { Entree } from './modules';

const lire = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
export const NOMS_LANGUES: Record<Langue, string> = { fr: 'Français', en: 'English', es: 'Español' };

/** Thème : celui de l'entreprise, sauf si l'utilisateur a choisi le sien dans son profil. */
function useThemeEntreprise(themeEntreprise?: string) {
  useEffect(() => {
    if (themeEntreprise) document.documentElement.dataset.themeEntreprise = themeEntreprise;
    const perso = lire('theme_perso');
    const th = (perso && (THEMES as readonly string[]).includes(perso) ? perso : themeEntreprise) as Theme | undefined;
    if (th && (THEMES as readonly string[]).includes(th)) appliquer(th, modeCourant());
  }, [themeEntreprise]);
}

function ChoixLangue() {
  const { t, i18n } = useTranslation();
  const { moi } = useAuth();
  const choisir = (l: Langue) => { changerLangue(l); if (moi) void put('/auth/preferences', { langue: l }).catch(() => {}); };
  return (
    <select className="choix-langue" aria-label={t('app.langue')} value={i18n.language} onChange={(e) => choisir(e.target.value as Langue)}>
      {LANGUES.map((l) => <option key={l} value={l}>{l.toUpperCase()} · {NOMS_LANGUES[l]}</option>)}
    </select>
  );
}

function MenuProfil({ nom, prenoms, sousTitre, onSortir }: { nom: string; prenoms: string; sousTitre: string; onSortir: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [ouvert, setOuvert] = useState(false);
  const [mode, setMode] = useState<Mode>(modeCourant());
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const fermer = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOuvert(false); };
    document.addEventListener('mousedown', fermer);
    return () => document.removeEventListener('mousedown', fermer);
  }, []);
  const basculerMode = () => { const m: Mode = mode === 'dark' ? 'light' : 'dark'; setMode(m); appliquer((document.documentElement.dataset.theme as Theme) ?? 'corporate', m); };
  return (
    <div className="profil-menu" ref={ref}>
      <button type="button" className="profil-btn" aria-haspopup="menu" aria-expanded={ouvert} aria-label={t('profil.menu')} onClick={() => setOuvert(!ouvert)}>
        <Avatar nom={nom} prenoms={prenoms} />
      </button>
      {ouvert && (
        <div className="profil-liste" role="menu">
          <div className="profil-qui"><strong>{prenoms} {nom}</strong><span>{sousTitre}</span></div>
          <button role="menuitem" onClick={() => { setOuvert(false); navigate('/profil'); }}><Icone nom="user" />{t('profil.titre')}</button>
          <button role="menuitem" onClick={basculerMode}><Icone nom={mode === 'dark' ? 'soleil' : 'lune'} />{mode === 'dark' ? t('profil.modeClair') : t('profil.modeSombre')}</button>
          <button role="menuitem" className="danger" onClick={onSortir}><Icone nom="sortie" />{t('app.deconnexion')}</button>
        </div>
      )}
    </div>
  );
}

function ChoixEntreprise({ valeur, onChange }: { valeur: string; onChange: (c: string) => void }) {
  const { t } = useTranslation();
  const { data } = useQuery({ queryKey: ['entreprises'], queryFn: () => get<any[]>('/plateforme/entreprises') });
  return (
    <select aria-label={t('ent.choisir')} value={valeur} onChange={(e) => onChange(e.target.value)}>
      <option value="">{t('ent.choisir')}</option>
      {(data ?? []).map((e) => <option key={e.id} value={e.code}>{e.raison_sociale}</option>)}
    </select>
  );
}

export default function App() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const lieu = useLocation();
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
  const pays = useQuery({ queryKey: ['pays'], queryFn: () => get<any[]>('/plateforme/pays'), enabled: !!moi, staleTime: Infinity });
  const notifs = useQuery({ queryKey: ['notif-compte', entreprise], queryFn: () => get<{ non_lues: number }>('/notifications/compte'), enabled: !!moi && lie, refetchInterval: 60000 });
  const valider = useQuery({ queryKey: ['a-valider'], queryFn: () => get<any[]>('/demandes/a-valider'), enabled: !!moi && lie && peut('conges', 'validation'), refetchInterval: 120000 });
  const nbNotifs = notifs.data?.non_lues ?? 0;
  const nbValider = valider.data?.length ?? 0;
  useThemeEntreprise(ent?.theme);
  useEffect(() => { setRecherche(''); }, [lieu.pathname]);

  if (chargement) return <div className="centre">{t('app.chargement')}</div>;
  if (!moi) return <Routes><Route path="*" element={<Connexion />} /></Routes>;

  const moiEmp = empMoi.data ?? null;
  const visible = (e: Entree) => {
    if (e.cle === 'accueil') return true;
    if (!lie) return false;
    if (e.bientot || e.toujours) return true;
    if (e.employe) return !!moi.utilisateur.employe_id;
    if (e.equipe && moi.droits[e.module!]?.perimetre === 'soi') return false;
    return peut(e.module!, e.niveau);
  };
  const aVoir = (chemin: string) => { const e = MENU.flatMap((g) => g.entrees).find((x) => x.chemin === chemin); return !!e && visible(e); };
  const lancer = (ev: FormEvent) => { ev.preventDefault(); navigate(`/employes?q=${encodeURIComponent(recherche)}`); };
  const nomEntreprise = ent?.raison_sociale ?? t('app.nom');
  const roleCode = moi.roles[0];
  const roleNom = i18n.exists(`roleNoms.${roleCode}`) ? t(`roleNoms.${roleCode}`) : roleCode;
  // Sans fiche employé liée, on affiche le rôle plutôt que la partie gauche de l'e-mail.
  const prenoms = moiEmp?.prenoms ?? roleNom;
  const nom = moiEmp?.nom ?? '';
  const paysEnt = (pays.data ?? []).find((p) => p.code === ent?.pays_code);
  const quitter = () => { setEntreprise(''); void sortir(); };

  return (
    <div className="shell" key={entreprise}>
      <nav className="side" aria-label="navigation">
        <div className="brand">
          {ent?.logo ? <img src={ent.logo} alt="" className="brand-logo" /> : <i>{(ent?.sigle || nomEntreprise).slice(0, 2).toUpperCase()}</i>}
          <span>{nomEntreprise}<small>RH Soft</small></span>
        </div>
        {estSuperAdmin && (
          <div className="groupe">
            <div className="grp">{t('nav.g_plateforme')}</div>
            <NavLink to="/entreprises" className={({ isActive }) => (isActive ? 'actif' : '')}><Icone nom="building" /><span className="lbl">{t('nav.entreprises')}</span></NavLink>
          </div>
        )}
        {MENU.map((g) => {
          const items = g.entrees.filter(visible);
          if (!items.length) return null;
          return (
            <div key={g.groupe} className="groupe">
              <div className="grp">{t(`nav.${g.groupe}`)}</div>
              {items.map((e) => (
                <NavLink key={e.cle} to={e.chemin} end={e.chemin === '/'} title={e.bientot ? t('bt.livraison', { n: e.bientot }) : undefined}
                  className={({ isActive }) => (isActive ? 'actif' : '') + (e.bientot ? ' bientot' : '')}>
                  <Icone nom={e.icone} /><span className="lbl">{t(`nav.${e.cle}`)}</span>
                  {e.bientot && <span className="tag">{t('nav.bientot')}</span>}
                  {e.cle === 'notifications' && nbNotifs > 0 && <span className="compte">{nbNotifs}</span>}
                  {e.cle === 'equipe' && nbValider > 0 && <span className="compte">{nbValider}</span>}
                </NavLink>
              ))}
            </div>
          );
        })}
        <NavLink to="/profil" className="me">
          <Avatar nom={nom} prenoms={prenoms} />
          <div><strong>{nom ? `${prenoms} ${nom}` : prenoms}</strong><small>{moiEmp ? roleNom : moi.utilisateur.email}</small></div>
        </NavLink>
      </nav>
      <div className="main">
        <header className="top">
          <form className="search" onSubmit={lancer} role="search">
            <Icone nom="search" taille={16} />
            <input type="search" aria-label={t('app.rechercher')} placeholder={t('tb.rechercher')} value={recherche} onChange={(e) => setRecherche(e.target.value)} />
          </form>
          <span className="qui" />
          {estSuperAdmin && <ChoixEntreprise valeur={entreprise} onChange={setEntreprise} />}
          {ent && <span className="pill"><i />{paysEnt ? libelle(paysEnt.nom, i18n.language) : ent.pays_code} · {ent.devise}</span>}
          <ChoixLangue />
          {lie ? <NavLink to="/notifications" className="cloche" title={t('tb.notifications')} aria-label={nbNotifs ? `${t('tb.notifications')} · ${nbNotifs}` : t('tb.notifications')}><Icone nom="bell" />{nbNotifs > 0 && <b>{nbNotifs > 99 ? '99+' : nbNotifs}</b>}</NavLink>
            : <span className="cloche" title={t('tb.notifications')} aria-label={t('tb.notifications')}><Icone nom="bell" /></span>}
          <MenuProfil nom={nom} prenoms={prenoms} sousTitre={moi.utilisateur.email} onSortir={quitter} />
        </header>
        <main className="content">
          <Routes>
            <Route path="/" element={<Accueil lie={lie} ent={ent} prenom={moiEmp?.prenoms} />} />
            <Route path="/profil" element={<Profil />} />
            {estSuperAdmin && <Route path="/entreprises" element={<Entreprises onOuvrir={(c) => { setEntreprise(c); navigate("/"); }} />} />}
            {lie && peut('organisation') && <Route path="/organisation" element={<Organisation />} />}
            {lie && peut('employes') && <Route path="/employes" element={<Employes />} />}
            {lie && peut('employes') && <Route path="/employes/:id" element={<EmployeFiche />} />}
            {lie && peut('contrats') && <Route path="/contrats" element={<Contrats />} />}
            {lie && peut('contrats') && <Route path="/contrats/:id" element={<ContratFiche />} />}
            {lie && peut('acces') && <Route path="/acces" element={<Acces />} />}
            {lie && peut('audit') && <Route path="/audit" element={<Audit />} />}
            {lie && peut('parametres') && <Route path="/parametres" element={<Parametres />} />}
            {lie && peut('documents') && <Route path="/documents" element={<Documents />} />}
            {lie && peut('cv') && <Route path="/cv" element={<Competences />} />}
            {lie && peut('cv') && <Route path="/cv/:id" element={<CvPage />} />}
            {lie && peut('employes') && <Route path="/imports" element={<Imports />} />}
            {aVoir('/conges') && <Route path="/conges" element={<Conges />} />}
            {aVoir('/feuilles-de-temps') && <Route path="/feuilles-de-temps" element={<FeuillesTemps />} />}
            {aVoir('/presence') && <Route path="/presence" element={<Presence />} />}
            {aVoir('/circuits') && <Route path="/circuits" element={<Circuits />} />}
            {aVoir('/equipe') && <Route path="/equipe" element={<Equipe />} />}
            {aVoir('/espace') && <Route path="/espace" element={<Espace />} />}
            {lie && <Route path="/notifications" element={<Notifications />} />}
            {aVoir('/bulletins') && <Route path="/bulletins" element={<Paie />} />}
            {lie && <Route path="/bulletins/:id" element={<BulletinVue />} />}
            {aVoir('/simulation') && <Route path="/simulation" element={<Simulation />} />}
            {aVoir('/rubriques') && <Route path="/rubriques" element={<Rubriques />} />}
            {aVoir('/rapports') && <Route path="/rapports" element={<Rapports />} />}
            {aVoir('/recrutement') && <Route path="/recrutement" element={<Recrutement />} />}
            {aVoir('/formations') && <Route path="/formations" element={<Formations />} />}
            {aVoir('/evaluations') && <Route path="/evaluations" element={<Evaluations />} />}
            {aVoir('/evaluations') && <Route path="/evaluations/:id" element={<EvaluationForm />} />}
            {lie && BIENTOT.map((e) => <Route key={e.cle} path={e.chemin} element={<Bientot cle={e.cle} />} />)}
            <Route path="/alertes" element={<Navigate to="/contrats" replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}
