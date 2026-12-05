/** Modules du produit : disponibles aujourd'hui ou annoncés avec leur livraison. */
/** niveau : niveau minimal sur le module ; employe : réservé aux comptes liés à une fiche ; equipe : masqué si le périmètre est « soi ». */
export type Entree = { cle: string; chemin: string; icone: string; module?: string; niveau?: string; employe?: boolean; equipe?: boolean; toujours?: boolean; bientot?: number; badge?: boolean };
export const MENU: { groupe: string; entrees: Entree[] }[] = [
  { groupe: 'g_pilotage', entrees: [
    { cle: 'accueil', chemin: '/', icone: 'home' },
    { cle: 'equipe', chemin: '/equipe', icone: 'users', module: 'conges', niveau: 'validation' },
    { cle: 'espace', chemin: '/espace', icone: 'user', employe: true },
    { cle: 'notifications', chemin: '/notifications', icone: 'bell', toujours: true },
    { cle: 'rapports', chemin: '/rapports', icone: 'chart', module: 'rapports' },
  ] },
  { groupe: 'g_personnel', entrees: [
    { cle: 'employes', chemin: '/employes', icone: 'users', module: 'employes' },
    { cle: 'contrats', chemin: '/contrats', icone: 'doc', module: 'contrats' },
    { cle: 'documents', chemin: '/documents', icone: 'folder', module: 'documents' },
    { cle: 'presence', chemin: '/presence', icone: 'clipboard', module: 'temps', equipe: true },
    { cle: 'feuilles', chemin: '/feuilles-de-temps', icone: 'clock', module: 'temps' },
    { cle: 'cv', chemin: '/cv', icone: 'id', module: 'cv' },
    { cle: 'conges', chemin: '/conges', icone: 'calendar', module: 'conges' },
  ] },
  { groupe: 'g_paie', entrees: [
    { cle: 'bulletins', chemin: '/bulletins', icone: 'wallet', module: 'paie' },
    { cle: 'simulation', chemin: '/simulation', icone: 'calc', module: 'remuneration' },
    { cle: 'rubriques', chemin: '/rubriques', icone: 'sigma', module: 'paie' },
  ] },
  { groupe: 'g_talents', entrees: [
    { cle: 'recrutement', chemin: '/recrutement', icone: 'search', module: 'recrutement' },
    { cle: 'formations', chemin: '/formations', icone: 'calendar', module: 'formation' },
    { cle: 'evaluations', chemin: '/evaluations', icone: 'check', module: 'evaluation' },
  ] },
  { groupe: 'g_config', entrees: [
    { cle: 'circuits', chemin: '/circuits', icone: 'flow', module: 'parametres' },
    { cle: 'organisation', chemin: '/organisation', icone: 'sitemap', module: 'organisation' },
    { cle: 'acces', chemin: '/acces', icone: 'lock', module: 'acces' },
    { cle: 'audit', chemin: '/audit', icone: 'list', module: 'audit' },
    { cle: 'imports', chemin: '/imports', icone: 'swap', module: 'employes' },
    { cle: 'parametres', chemin: '/parametres', icone: 'sliders', module: 'parametres' },
  ] },
];
export const BIENTOT = MENU.flatMap((g) => g.entrees).filter((e) => e.bientot);
