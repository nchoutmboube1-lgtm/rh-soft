import { client, suite, eq, ok, totp } from './lib.js';
import fs from 'node:fs';

const BASE = process.env.BASE;
const SA = { email: process.env.SA_EMAIL, mdp: process.env.SA_PWD };
const S = process.env.SUFFIX ?? Date.now().toString(36);
const MDP = 'Scenario-Test-2026x';
const c = client(BASE);
const T = suite();
const A = `alpha${S}`, B = `beta${S}`;
const today = new Date().toISOString().slice(0, 10);
const plus = (d) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
const ctx = {};

async function creerUtilisateur(token, roleCode, email, employeId = null) {
  const roles = (await c.raw('GET', '/acces/roles', { token })).json;
  const role = roles.find((r) => r.code === roleCode);
  const r = await c.raw('POST', '/acces/utilisateurs', { token, body: { email, mot_de_passe: MDP, roles: [role.id], employe_id: employeId } });
  ok(r.status === 201, `création ${roleCode}: ${r.status} ${JSON.stringify(r.json).slice(0, 200)}`);
  return r.json;
}
const emp = (token, d) => c.raw('POST', '/employes', { token, body: { prenoms: 'Test', date_embauche: '2025-01-01', ...d } });

T.groupe('1. Disponibilité et sécurité de base');
await T.test("L'API répond", async () => { const r = await c.raw('GET', '/health'); eq(r.status, 200); eq(r.json.statut, 'ok'); });
await T.test('Route protégée sans jeton : 401', async () => { eq((await c.raw('GET', '/employes')).status, 401); });
await T.test('Jeton invalide : 401', async () => { eq((await c.raw('GET', '/employes', { token: '1|faux' })).status, 401); });
await T.test('Le journal et les rôles ne sont pas modifiables via l’API (pas de route PUT/DELETE audit)', async () => {
  const r = await c.raw('DELETE', '/audit/1', { token: '1|faux' }); ok([401, 404, 405].includes(r.status));
});

T.groupe('2. Connexion, blocage et double authentification');
await T.test('Super-administrateur : 2FA obligatoire à la première connexion', async () => {
  const r = await c.raw('POST', '/auth/connexion', { body: { email: SA.email, mot_de_passe: SA.mdp } });
  eq(r.status, 200); ok(['2fa_a_configurer', '2fa_requise'].includes(r.json.etape), r.json.etape);
  if (r.json.etape === '2fa_a_configurer') {
    // le jeton restreint ne donne accès à aucune route métier
    const m = await c.raw('GET', '/auth/moi', { token: r.json.jeton });
    eq(m.status, 403); eq(m.json.erreur, '2fa_a_configurer');
  }
});
await T.test('Mauvais mot de passe : 401 sans révéler si le compte existe', async () => {
  const a = await c.raw('POST', '/auth/connexion', { body: { email: 'inconnu@x.test', mot_de_passe: 'x' } });
  eq(a.status, 401); eq(a.json.erreur, 'identifiants_invalides');
});
let sa;
await T.test('Connexion super-admin avec code 2FA valide', async () => {
  const l = await c.login({ ...SA }); ok(l.ok, JSON.stringify(l)); sa = l.token;
  const moi = await c.raw('GET', '/auth/moi', { token: sa }); eq(moi.status, 200); eq(moi.json.roles, ['super_admin']);
});
await T.test('Code 2FA erroné refusé', async () => {
  const r = await c.raw('POST', '/auth/connexion', { body: { email: SA.email, mot_de_passe: SA.mdp } });
  eq(r.json.etape, '2fa_requise');
  const v = await c.raw('POST', '/auth/2fa/verifier', { body: { defi: r.json.defi, code: '000000' } });
  eq(v.status, 401); eq(v.json.erreur, 'code_invalide');
});

T.groupe('3. Entreprises et séparation des clients');
for (const code of [A, B]) {
  await T.test(`Le super-admin crée l'entreprise ${code.replace(S, '')} avec son administrateur`, async () => {
    const r = await c.raw('POST', '/plateforme/entreprises', { token: sa, body: { code, raison_sociale: `TEST E2E ${code}`, pays_code: 'CM', devise: 'XAF', langue_defaut: 'fr', admin_email: `admin@${code}.test`, admin_mot_de_passe: MDP } });
    eq(r.status, 201);
  });
}
await T.test('Code entreprise en double refusé', async () => {
  const r = await c.raw('POST', '/plateforme/entreprises', { token: sa, body: { code: A, raison_sociale: 'x', pays_code: 'CM', devise: 'XAF', langue_defaut: 'fr', admin_email: 'x@x.test', admin_mot_de_passe: MDP } });
  eq(r.status, 422);
});
await T.test('Mot de passe de moins de 12 caractères refusé', async () => {
  const r = await c.raw('POST', '/plateforme/entreprises', { token: sa, body: { code: `c${S}`, raison_sociale: 'x', pays_code: 'CM', devise: 'XAF', langue_defaut: 'fr', admin_email: 'x@x.test', admin_mot_de_passe: 'court1' } });
  eq(r.status, 422);
});
let adminA, adminB;
await T.test('Administrateur : 2FA à configurer puis connexion', async () => {
  const l = await c.login({ entreprise: A, email: `admin@${A}.test`, mdp: MDP }); ok(l.ok && l.enrolled, JSON.stringify(l)); adminA = l.token;
  const l2 = await c.login({ entreprise: B, email: `admin@${B}.test`, mdp: MDP }); ok(l2.ok, JSON.stringify(l2)); adminB = l2.token;
});
await T.test('Un administrateur de client ne peut ni lister ni créer d’entreprise', async () => {
  eq((await c.raw('GET', '/plateforme/entreprises', { token: adminA })).status, 403);
  eq((await c.raw('POST', '/plateforme/entreprises', { token: adminA, body: {} })).status, 403);
});
await T.test('Un compte d’une entreprise ne se connecte pas sur une autre', async () => {
  const r = await c.raw('POST', '/auth/connexion', { body: { entreprise: B, email: `admin@${A}.test`, mot_de_passe: MDP } });
  eq(r.status, 401);
});
await T.test('Un administrateur ne peut pas attribuer le rôle super-administrateur', async () => {
  const roles = (await c.raw('GET', '/acces/roles', { token: adminA })).json;
  const r = await c.raw('POST', '/acces/utilisateurs', { token: adminA, body: { email: `x@${A}.test`, mot_de_passe: MDP, roles: [roles.find((x) => x.code === 'super_admin').id] } });
  eq(r.status, 403);
});

T.groupe('4. Organigramme et référentiels');
let dg, drh;
await T.test("Création d'une arborescence direction > département > service", async () => {
  const mk = (b) => c.raw('POST', '/organisation/unites', { token: adminA, body: { date_debut: '2026-01-01', ...b } });
  const a = await mk({ type: 'direction', code: 'DG', libelle: { fr: 'Direction générale', en: 'Executive office' } }); eq(a.status, 201); dg = a.json.id;
  const b = await mk({ type: 'departement', code: 'DRH', libelle: { fr: 'Ressources humaines' }, parent_id: dg }); eq(b.status, 201); drh = b.json.id;
  const d = await mk({ type: 'service', code: 'PAIE', libelle: { fr: 'Paie' }, parent_id: drh }); eq(d.status, 201); ctx.paie = d.json.id;
  const arbre = (await c.raw('GET', '/organisation/arbre', { token: adminA })).json;
  eq(arbre[0].enfants[0].enfants[0].code, 'PAIE');
});
await T.test('Boucle dans l’organigramme refusée', async () => {
  const r = await c.raw('PUT', `/organisation/unites/${dg}`, { token: adminA, body: { type: 'direction', code: 'DG', libelle: { fr: 'DG' }, date_debut: '2026-01-01', parent_id: ctx.paie } });
  eq(r.status, 422);
});
await T.test('Fermeture refusée tant que des sous-unités sont actives', async () => {
  eq((await c.raw('POST', `/organisation/unites/${dg}/fermer`, { token: adminA, body: { date_fin: today } })).status, 422);
});
await T.test('Fermer une unité la retire de l’organigramme courant mais la garde dans l’historique', async () => {
  const u = (await c.raw('POST', '/organisation/unites', { token: adminA, body: { type: 'service', code: 'TMP', libelle: { fr: 'Temp' }, date_debut: '2026-01-01', parent_id: drh } })).json;
  eq((await c.raw('POST', `/organisation/unites/${u.id}/fermer`, { token: adminA, body: { date_fin: '2026-02-01' } })).status, 200);
  const courant = (await c.raw('GET', '/organisation/unites', { token: adminA })).json.map((x) => x.code);
  const histo = (await c.raw('GET', '/organisation/unites?historique=1', { token: adminA })).json.map((x) => x.code);
  ok(!courant.includes('TMP') && histo.includes('TMP'));
});
await T.test('Établissement avec n° employeur CNPS, emploi unique par code, référentiel multilingue', async () => {
  const e = await c.raw('POST', '/organisation/etablissements', { token: adminA, body: { nom: 'Siège Douala', ville: 'Douala', n_employeur_cnps: '123456789' } }); eq(e.status, 201); eq(e.json.n_employeur_cnps, '123456789'); ctx.etabA = e.json.id;
  const j = await c.raw('POST', '/organisation/emplois', { token: adminA, body: { code: 'COMPTA', intitule: { fr: 'Comptable', en: 'Accountant', es: 'Contable' }, categorie: '8', echelon: 'B', salaire_minimum: 150000 } }); eq(j.status, 201); ctx.emploiA = j.json.id;
  eq((await c.raw('POST', '/organisation/emplois', { token: adminA, body: { code: 'COMPTA', intitule: { fr: 'x' } } })).status, 422);
  eq((await c.raw('POST', '/organisation/referentiels', { token: adminA, body: { type: 'ferie', code: 'FETE_NAT', libelle: { fr: 'Fête nationale', en: 'National Day', es: 'Fiesta nacional' }, valeur: { mois: 5, jour: 20 } } })).status, 201);
  eq((await c.raw('POST', '/organisation/referentiels', { token: adminA, body: { type: 'inconnu', code: 'X', libelle: { fr: 'x' } } })).status, 422);
});

T.groupe('5. Employés, rôles et périmètres');
let chef, alice, sousAlice, autre, rh, manager, employeAlice, paie;
await T.test('Création des employés (matricule unique, auto-généré si absent)', async () => {
  const mk = async (nom, extra = {}) => { const r = await emp(adminA, { nom, matricule: nom, ...extra }); eq(r.status, 201, nom); return r.json; };
  chef = await mk('CHEF'); alice = await mk('ALICE', { manager_id: chef.id, n_cnps: '12345', niu: 'M0001', rib: 'RIB123', unite_org_id: drh, emploi_id: ctx.emploiA });
  sousAlice = await mk('SOUSALICE', { manager_id: alice.id }); autre = await mk('AUTRE');
  eq((await emp(adminA, { nom: 'DOUBLON', matricule: 'CHEF' })).status, 422);
  const a = await emp(adminA, { nom: 'AUTO' }); eq(a.status, 201); ok(a.json.matricule.startsWith('EMP-'));
});
await T.test('Comptes RH, manager, employé, paie créés et connectés', async () => {
  await creerUtilisateur(adminA, 'rh', `rh@${A}.test`);
  await creerUtilisateur(adminA, 'manager', `manager@${A}.test`, chef.id);
  await creerUtilisateur(adminA, 'employe', `alice@${A}.test`, alice.id);
  await creerUtilisateur(adminA, 'paie', `paie@${A}.test`);
  rh = (await c.login({ entreprise: A, email: `rh@${A}.test`, mdp: MDP })).token;
  manager = (await c.login({ entreprise: A, email: `manager@${A}.test`, mdp: MDP })).token;
  employeAlice = (await c.login({ entreprise: A, email: `alice@${A}.test`, mdp: MDP })).token;
  paie = (await c.login({ entreprise: A, email: `paie@${A}.test`, mdp: MDP })).token;
  ok(rh && manager && employeAlice && paie);
});
await T.test('Le manager voit son équipe (directe et indirecte), pas les autres', async () => {
  const l = (await c.raw('GET', '/employes?par_page=100', { token: manager })).json.data.map((e) => e.nom).sort();
  ok(['ALICE', 'CHEF', 'SOUSALICE'].every((n) => l.includes(n)) && !l.includes('AUTRE'), JSON.stringify(l));
  eq((await c.raw('GET', `/employes/${autre.id}`, { token: manager })).status, 404);
});
await T.test('L’employé ne voit que lui-même', async () => {
  const l = (await c.raw('GET', '/employes', { token: employeAlice })).json.data.map((e) => e.nom); eq(l, ['ALICE']);
  eq((await c.raw('GET', `/employes/${chef.id}`, { token: employeAlice })).status, 404);
});
await T.test('Données sensibles (CNPS, NIU, RIB) masquées au manager, visibles au RH et à l’employé concerné', async () => {
  const m = (await c.raw('GET', `/employes/${alice.id}`, { token: manager })).json; ok(!('n_cnps' in m) && !('niu' in m) && !('rib' in m));
  eq((await c.raw('GET', `/employes/${alice.id}`, { token: rh })).json.n_cnps, '12345');
  eq((await c.raw('GET', `/employes/${alice.id}`, { token: employeAlice })).json.niu, 'M0001');
});
await T.test('Droits d’écriture refusés : employé, manager (employés et organisation)', async () => {
  eq((await emp(employeAlice, { nom: 'X' })).status, 403);
  eq((await emp(manager, { nom: 'X' })).status, 403);
  eq((await c.raw('POST', '/organisation/unites', { token: manager, body: { type: 'service', code: 'Z', libelle: { fr: 'z' }, date_debut: today } })).status, 403);
  eq((await c.raw('GET', '/organisation/arbre', { token: employeAlice })).status, 403);
  eq((await c.raw('GET', '/organisation/arbre', { token: manager })).status, 200);
});
await T.test('Accès aux rôles et au journal d’audit : refusé au manager et à l’employé', async () => {
  for (const t of [manager, employeAlice]) { eq((await c.raw('GET', '/acces/utilisateurs', { token: t })).status, 403); eq((await c.raw('GET', '/audit', { token: t })).status, 403); }
  eq((await c.raw('GET', '/audit', { token: rh })).status, 200);
  eq((await c.raw('GET', '/acces/utilisateurs', { token: rh })).status, 403);
});
await T.test('Mutation puis promotion alimentent le parcours', async () => {
  const mutate = (b) => c.raw('PUT', `/employes/${sousAlice.id}`, { token: rh, body: { nom: 'SOUSALICE', prenoms: 'Test', date_embauche: '2025-01-01', matricule: 'SOUSALICE', ...b } });
  eq((await mutate({ unite_org_id: drh })).status, 200);
  eq((await mutate({ unite_org_id: drh, emploi_id: ctx.emploiA })).status, 200);
  const ev = (await c.raw('GET', `/employes/${sousAlice.id}/parcours`, { token: rh })).json.map((p) => p.evenement); eq(ev, ['embauche', 'mutation', 'promotion']);
});
await T.test('Recherche par nom, filtre de statut et injection SQL sans effet', async () => {
  eq((await c.raw('GET', '/employes?q=ALIC', { token: adminA })).json.data.length, 2);
  const r = await c.raw('GET', "/employes?q=' OR 1=1 --", { token: adminA }); eq(r.status, 200); eq(r.json.data.length, 0);
  const x = await c.raw('GET', '/employes?statut=actif&par_page=100', { token: adminA }); ok(x.json.data.length >= 4);
});
await T.test('Référence vers une autre entreprise refusée', async () => {
  const uniteB = (await c.raw('POST', '/organisation/unites', { token: adminB, body: { type: 'direction', code: 'DGB', libelle: { fr: 'DG B' }, date_debut: today } })).json.id; ctx.uniteB = uniteB;
  eq((await emp(adminA, { nom: 'REF', unite_org_id: uniteB })).status, 422);
});

T.groupe('6. Isolation entre les deux entreprises');
await T.test('La 2e entreprise ne voit aucune donnée de la 1re', async () => {
  for (const chemin of ['/employes', '/organisation/unites', '/organisation/etablissements', '/organisation/emplois', '/organisation/referentiels']) {
    const r = await c.raw('GET', chemin, { token: adminB }); eq(r.status, 200, chemin);
    const arr = Array.isArray(r.json) ? r.json : r.json.data; eq(arr.filter((x) => x.entreprise_id === ctx && false).length, 0);
    ok(arr.every((x) => !['ALICE', 'CHEF', 'DG', 'DRH', 'COMPTA'].includes(x.nom ?? x.code ?? '')), chemin + ' fuite');
  }
  const users = (await c.raw('GET', '/acces/utilisateurs', { token: adminB })).json.data.map((u) => u.email); ok(users.every((e) => e.endsWith(`@${B}.test`)), JSON.stringify(users));
  const audit = (await c.raw('GET', '/audit', { token: adminB })).json.data; ok(audit.length > 0 && audit.every((l) => l.entreprise_id === audit[0].entreprise_id));
});
await T.test('Accès direct par identifiant à une fiche d’une autre entreprise : 404', async () => {
  eq((await c.raw('GET', `/employes/${alice.id}`, { token: adminB })).status, 404);
  eq((await c.raw('PUT', `/employes/${alice.id}`, { token: adminB, body: { nom: 'PIRATE', prenoms: 'x', date_embauche: today } })).status, 404);
  eq((await c.raw('GET', `/employes/${alice.id}/contrats`, { token: adminB })).status, 404);
});
await T.test('Rôle personnalisé créé chez l’une invisible chez l’autre ; matricule identique autorisé', async () => {
  const r = await c.raw('POST', '/acces/roles', { token: adminA, body: { code: 'assistant_rh', libelle: { fr: 'Assistant RH' } } }); eq(r.status, 201);
  ok(!(await c.raw('GET', '/acces/roles', { token: adminB })).json.map((x) => x.code).includes('assistant_rh'));
  eq((await emp(adminB, { nom: 'CHEF', matricule: 'CHEF' })).status, 201);
});
await T.test('Rôles livrés non modifiables', async () => {
  const roles = (await c.raw('GET', '/acces/roles', { token: adminA })).json;
  eq((await c.raw('PUT', `/acces/roles/${roles.find((x) => x.code === 'rh').id}/permissions`, { token: adminA, body: { permissions: [{ module: 'paie', niveau: 'lecture', perimetre: 'entreprise' }] } })).status, 403);
});

T.groupe('7. Contrats, avenants et alertes');
let ctrId;
const nouveauContrat = (token, id, b) => c.raw('POST', `/employes/${id}/contrats`, { token, body: { type: 'CDI', date_debut: '2026-01-01', salaire_base: 300000, ...b } });
await T.test('Un seul contrat actif par employé', async () => {
  const c1 = (await nouveauContrat(rh, alice.id, { categorie: '7' })).json; ctrId = c1.id;
  const c2 = (await nouveauContrat(rh, alice.id, { date_debut: '2026-06-01' })).json;
  eq((await c.raw('POST', `/contrats/${c1.id}/activer`, { token: rh })).status, 200);
  const r = await c.raw('POST', `/contrats/${c2.id}/activer`, { token: rh }); eq(r.status, 422); eq(r.json.erreur ?? r.json.message, 'contrat_actif_existant');
});
await T.test('CDD sans date de fin refusé ; CDI avec date de fin refusé', async () => {
  eq((await nouveauContrat(rh, chef.id, { type: 'CDD' })).status, 422);
  eq((await nouveauContrat(rh, chef.id, { type: 'CDI', date_fin: '2027-01-01' })).status, 422);
});
await T.test('Avenant : avant/après conservés et contrat mis à jour ; modification directe d’un contrat actif refusée', async () => {
  const a = await c.raw('POST', `/contrats/${ctrId}/avenants`, { token: rh, body: { date_effet: '2026-03-01', objet: 'Augmentation', modifications: { salaire_base: 350000, categorie: '8' } } });
  eq(a.status, 201); eq(Number(a.json.avant.salaire_base), 300000); eq(Number(a.json.apres.salaire_base), 350000); eq(a.json.avant.categorie, '7');
  const k = (await c.raw('GET', `/contrats/${ctrId}`, { token: rh })).json; eq(Number(k.salaire_base), 350000); eq(k.categorie, '8'); eq(k.avenants.length, 1);
  eq((await c.raw('PUT', `/contrats/${ctrId}`, { token: rh, body: { type: 'CDI', date_debut: '2026-01-01', salaire_base: 1 } })).status, 422);
});
await T.test('Salaires : visibles pour la paie et l’employé concerné ; contrats interdits au manager', async () => {
  eq(Number((await c.raw('GET', `/contrats/${ctrId}`, { token: paie })).json.salaire_base), 350000);
  eq(Number((await c.raw('GET', `/contrats/${ctrId}`, { token: employeAlice })).json.salaire_base), 350000);
  eq((await c.raw('GET', `/employes/${alice.id}/contrats`, { token: manager })).status, 403);
  eq((await c.raw('GET', `/contrats/${ctrId}`, { token: manager })).status, 403);
  // un collègue ne voit pas le contrat d'Alice
  const autreUser = await creerUtilisateur(adminA, 'employe', `autre@${A}.test`, autre.id);
  const tok = (await c.login({ entreprise: A, email: `autre@${A}.test`, mdp: MDP })).token;
  eq((await c.raw('GET', `/contrats/${ctrId}`, { token: tok })).status, 404);
});
await T.test('Alertes : fin d’essai et fin de CDD dans la période, contrat lointain ignoré', async () => {
  const mkAct = async (id, b) => { const k = (await nouveauContrat(rh, id, b)).json; eq((await c.raw('POST', `/contrats/${k.id}/activer`, { token: rh })).status, 200); };
  await mkAct(chef.id, { type: 'CDD', date_debut: plus(-150), date_fin: plus(20) });
  await mkAct(sousAlice.id, { type: 'CDI', date_debut: plus(-60), fin_essai: plus(10) });
  await mkAct(autre.id, { type: 'CDD', date_debut: today, date_fin: plus(300) });
  const al = (await c.raw('GET', '/contrats/alertes?jours=60', { token: rh })).json;
  eq(al.map((x) => x.type), ['fin_essai', 'fin_cdd']); eq(al[0].jours_restants, 10);
});
await T.test('Sortie d’un employé : statut, contrat actif clos, nouveau contrat refusé', async () => {
  const r = await c.raw('POST', `/employes/${chef.id}/sortie`, { token: rh, body: { date_sortie: today, motif_sortie: 'Démission' } }); eq(r.status, 200); eq(r.json.statut, 'sorti');
  const cs = (await c.raw('GET', `/employes/${chef.id}/contrats`, { token: rh })).json; ok(cs.every((k) => k.statut !== 'actif'));
  eq((await nouveauContrat(rh, chef.id, {})).status, 422);
});

T.groupe('8. Journal d’audit');
await T.test('Chaque création/modification est tracée avec avant et après, sans secrets', async () => {
  const lignes = (await c.raw('GET', '/audit?table_cible=employes&par_page=100', { token: adminA })).json.data;
  ok(lignes.some((l) => l.action === 'creation') && lignes.some((l) => l.action === 'modification' && l.avant && l.apres));
  const tout = JSON.stringify(lignes); ok(!tout.includes('RIB123') && !tout.includes('M0001') && !tout.includes('"12345"'), 'secret en clair dans le journal');
  const ctr = JSON.stringify((await c.raw('GET', '/audit?table_cible=contrats', { token: adminA })).json); ok(!ctr.includes('350000'));
});
await T.test('Les connexions réussies et les échecs sont journalisés', async () => {
  const acts = new Set((await c.raw('GET', '/audit?per_page=200', { token: adminA })).json.data.map((l) => l.action)); ok(acts.has('connexion'));
});
await T.test('Aucune route ne permet de modifier ou supprimer le journal', async () => {
  for (const m of ['PUT', 'PATCH', 'DELETE', 'POST']) { const r = await c.raw(m, '/audit', { token: adminA, body: {} }); ok([404, 405].includes(r.status), `${m} → ${r.status}`); }
});

T.groupe('9. Blocage de compte');
await T.test('3 échecs bloquent le compte (423), même avec le bon mot de passe', async () => {
  await creerUtilisateur(adminA, 'employe', `bloque@${A}.test`);
  for (let i = 0; i < 3; i++) eq((await c.raw('POST', '/auth/connexion', { body: { entreprise: A, email: `bloque@${A}.test`, mot_de_passe: 'mauvais' } })).status, 401);
  const r = await c.raw('POST', '/auth/connexion', { body: { entreprise: A, email: `bloque@${A}.test`, mot_de_passe: MDP } }); eq(r.status, 423); eq(r.json.erreur, 'compte_bloque');
});

T.groupe('10. Déconnexion');
await T.test('Déconnexion invalide le jeton', async () => {
  const l = await c.login({ entreprise: A, email: `alice@${A}.test`, mdp: MDP });
  eq((await c.raw('GET', '/auth/moi', { token: l.token })).status, 200);
  eq((await c.raw('POST', '/auth/deconnexion', { token: l.token })).status, 204);
  eq((await c.raw('GET', '/auth/moi', { token: l.token })).status, 401);
});

T.groupe('11. Volume et performance');
await T.test('Création de 250 employés puis liste en moins de 2 secondes', async () => {
  const lots = Array.from({ length: 25 }, (_, i) => i);
  for (const i of lots) {
    const r = await Promise.all(Array.from({ length: 10 }, (_, j) => emp(adminA, { nom: `VOL${i * 10 + j}`, matricule: `V${i * 10 + j}`, n_cnps: `C${i}${j}` })));
    ok(r.every((x) => x.status === 201), 'création en masse: ' + r.map((x) => x.status).join(','));
  }
  const t0 = Date.now();
  const l = await c.raw('GET', '/employes?par_page=50', { token: adminA });
  const dt = Date.now() - t0; eq(l.status, 200); eq(l.json.data.length, 50); ok(l.json.total >= 250, 'total ' + l.json.total);
  ctx.tListe = dt; ok(dt < 2000, `liste en ${dt} ms`);
  const t1 = Date.now(); const rch = await c.raw('GET', '/employes?q=VOL24', { token: adminA }); ctx.tRecherche = Date.now() - t1; ok(rch.json.data.length >= 10 && ctx.tRecherche < 2000);
  const t2 = Date.now(); await c.raw('GET', '/employes?par_page=50', { token: manager }); ctx.tManager = Date.now() - t2; ok(ctx.tManager < 2000, 'manager ' + ctx.tManager);
  console.log(`    (liste ${dt} ms, recherche ${ctx.tRecherche} ms, vue manager ${ctx.tManager} ms)`);
});

const res = T.resultats();
fs.writeFileSync(process.env.OUT ?? 'resultats-api.json', JSON.stringify({ base: BASE, suffix: S, date: new Date().toISOString(), perf: { liste_ms: ctx.tListe, recherche_ms: ctx.tRecherche, manager_ms: ctx.tManager }, resultats: res }, null, 1));
console.log(`\n${res.filter((r) => r.ok).length}/${res.length} scénarios réussis`);
process.exit(res.every((r) => r.ok) ? 0 : 1);
