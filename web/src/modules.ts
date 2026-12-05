/** Modules du produit : disponibles aujourd'hui ou annoncés avec leur livraison. */
export type Entree = { cle: string; chemin: string; icone: string; module?: string; bientot?: number; badge?: boolean };
export const MENU: { groupe: string; entrees: Entree[] }[] = [
  { groupe: 'g_pilotage', entrees: [
    { cle: 'accueil', chemin: '/', icone: 'home' },
    { cle: 'equipe', chemin: '/equipe', icone: 'users', bientot: 7 },
    { cle: 'espace', chemin: '/espace', icone: 'user', bientot: 7 },
    { cle: 'notifications', chemin: '/notifications', icone: 'bell', bientot: 7 },
    { cle: 'rapports', chemin: '/rapports', icone: 'chart', bientot: 9 },
  ] },
  { groupe: 'g_personnel', entrees: [
    { cle: 'employes', chemin: '/employes', icone: 'users', module: 'employes' },
    { cle: 'contrats', chemin: '/contrats', icone: 'doc', module: 'contrats' },
    { cle: 'documents', chemin: '/documents', icone: 'folder', module: 'documents' },
    { cle: 'presence', chemin: '/presence', icone: 'clipboard', bientot: 7 },
    { cle: 'feuilles', chemin: '/feuilles-de-temps', icone: 'clock', bientot: 7 },
    { cle: 'cv', chemin: '/cv', icone: 'id', module: 'cv' },
    { cle: 'conges', chemin: '/conges', icone: 'calendar', bientot: 7 },
  ] },
  { groupe: 'g_paie', entrees: [
    { cle: 'bulletins', chemin: '/bulletins', icone: 'wallet', bientot: 8 },
    { cle: 'simulation', chemin: '/simulation', icone: 'calc', bientot: 8 },
    { cle: 'rubriques', chemin: '/rubriques', icone: 'sigma', bientot: 8 },
  ] },
  { groupe: 'g_config', entrees: [
    { cle: 'circuits', chemin: '/circuits', icone: 'flow', bientot: 7 },
    { cle: 'organisation', chemin: '/organisation', icone: 'sitemap', module: 'organisation' },
    { cle: 'acces', chemin: '/acces', icone: 'lock', module: 'acces' },
    { cle: 'audit', chemin: '/audit', icone: 'list', module: 'audit' },
    { cle: 'imports', chemin: '/imports', icone: 'swap', module: 'employes' },
    { cle: 'parametres', chemin: '/parametres', icone: 'sliders', module: 'parametres' },
  ] },
];
export const BIENTOT = MENU.flatMap((g) => g.entrees).filter((e) => e.bientot);
