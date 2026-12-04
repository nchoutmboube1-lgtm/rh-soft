import { client, ok } from './lib.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
const BASE = process.env.BASE, SA = { email: process.env.SA_EMAIL, mdp: process.env.SA_PWD };
const c = client(BASE);
const pw = () => 'Dla' + crypto.randomBytes(9).toString('base64url').replace(/[-_]/g, 'x') + '#26';
const CODE = 'littoral';
const sa = (await c.login({ ...SA })).token; ok(sa, 'login SA');
const mk = async (m, p, b, e) => { const r = await c.raw(m, p, { token: sa, body: b, entreprise: e }); ok(r.status < 300, `${m} ${p} ${r.status} ${JSON.stringify(r.json).slice(0, 200)}`); return r.json; };
const pAdmin = pw();
const E = CODE;
const existantes = (await c.raw('GET', '/plateforme/entreprises', { token: sa })).json;
if (!(existantes.data ?? existantes).some((x) => x.code === CODE)) await mk('POST', '/plateforme/entreprises', { code: CODE, raison_sociale: 'Littoral Logistique SARL', pays_code: 'CM', devise: 'XAF', langue_defaut: 'fr', theme: 'corporate', admin_email: 'admin@littoral-logistique.cm', admin_mot_de_passe: pAdmin });
const eta = await mk('POST', '/organisation/etablissements', { nom: 'Siège Bonanjo', ville: 'Douala', n_employeur_cnps: '612345678' }, E);
await mk('POST', '/organisation/etablissements', { nom: 'Entrepôt Bassa', ville: 'Douala', n_employeur_cnps: '612345679' }, E);
const u = async (type, code, fr, parent_id) => (await mk('POST', '/organisation/unites', { type, code, libelle: { fr }, parent_id, date_debut: '2025-01-01' }, E)).id;
const dg = await u('direction', 'DG', 'Direction générale');
const drh = await u('departement', 'DRH', 'Ressources humaines', dg);
const paieU = await u('service', 'PAIE', 'Paie et administration du personnel', drh);
const daf = await u('departement', 'DAF', 'Administration et finances', dg);
const compta = await u('service', 'COMPTA', 'Comptabilité', daf);
const dex = await u('departement', 'DEX', 'Exploitation et logistique', dg);
const transit = await u('service', 'TRANSIT', 'Transit et douane (Port de Douala)', dex);
const flotte = await u('service', 'FLOTTE', 'Flotte et transport', dex);
const comm = await u('departement', 'COM', 'Commercial', dg);
const emplois = {};
for (const [code, fr, cat, ech] of [['DG', 'Directeur général', '12', 'C'], ['DRH', 'Responsable RH', '10', 'B'], ['GEST', 'Gestionnaire de paie', '8', 'A'], ['CPT', 'Comptable', '8', 'B'], ['DECL', 'Déclarant en douane', '7', 'C'], ['CHAUF', 'Chauffeur poids lourd', '5', 'B'], ['MAG', 'Magasinier', '4', 'A'], ['COMM', 'Commercial', '8', 'A'], ['ASSIST', 'Assistant(e) de direction', '6', 'B']])
  emplois[code] = (await mk('POST', '/organisation/emplois', { code, intitule: { fr }, categorie: cat, echelon: ech }, E)).id;
const today = new Date(); const d = (n) => new Date(today.getTime() + n * 864e5).toISOString().slice(0, 10);
const gens = [
  ['M','MBARGA','Paul-Émile','DG',dg,'DG',1200000,'CDI','2019-02-01'],
  ['Mme','NGO BAYIHA','Christelle','DRH',drh,'DRH',650000,'CDI','2020-03-02'],
  ['M','FOTSO','Armand','GEST',paieU,'GEST',380000,'CDI','2021-06-01'],
  ['Mme','TCHOUA','Nadège','GEST',paieU,'GEST',360000,'CDI','2022-09-01'],
  ['M','KAMGA','Hervé','CPT',compta,'CPT',420000,'CDI','2020-11-16'],
  ['Mme','ESSOMBA','Rosine','CPT',compta,'CPT',400000,'CDD','2025-12-01'],
  ['M','NJOYA','Ibrahim','DECL',transit,'DECL',450000,'CDI','2018-05-07'],
  ['M','ATANGANA','Serge','DECL',transit,'DECL',430000,'CDI','2021-01-11'],
  ['Mme','BELL','Marie-Claire','DECL',transit,'DECL',410000,'CDD','2026-01-05'],
  ['M','ONANA','Joël','CHAUF',flotte,'CHAUF',220000,'CDI','2019-08-19'],
  ['M','TAGNE','Boris','CHAUF',flotte,'CHAUF',215000,'CDI','2020-02-03'],
  ['M','MANGA','Fabrice','CHAUF',flotte,'CHAUF',210000,'CDD','2025-12-15'],
  ['M','EYENGA','Patrick','MAG',flotte,'MAG',165000,'CDI','2022-04-04'],
  ['Mme','DJOMO','Sandrine','COMM',comm,'COMM',480000,'CDI','2021-10-04'],
  ['M','KOUAM','Thierry','COMM',comm,'COMM',470000,'CDI','2023-01-09'],
  ['Mme','NDOUMBE','Léonie','ASSIST',dg,'ASSIST',310000,'CDI','2022-02-14'],
  ['M','WANDJI','Cyrille','MAG',flotte,'MAG',160000,'essai','2026-11-02'],
];
const cree = [];
let n = 1;
for (const [civ, nom, pre, em, unite, empl, sal, type, deb] of gens) {
  const e = await mk('POST', '/employes', { civilite: civ, sexe: civ === 'M' ? 'M' : 'F', nom, prenoms: pre, matricule: 'LL' + String(n).padStart(3, '0'), date_naissance: `${1975 + (n * 3) % 25}-0${1 + n % 9}-1${n % 9}`, lieu_naissance: 'Douala', nationalite: 'CM', situation_familiale: n % 3 ? 'marie' : 'celibataire', nb_enfants: n % 4, telephone: `+2376${70000000 + n * 137}`, email: `${pre.split(/[ -]/)[0].toLowerCase().normalize('NFD').replace(/[^a-z]/g, '')}.${nom.split(' ')[0].toLowerCase()}@littoral-logistique.cm`, adresse: 'Douala, Littoral', n_cnps: `${200000000 + n * 7919}`, niu: `M01${String(2000 + n).padStart(6, '0')}A`, rib: `10005 00001 ${String(10000000000 + n * 31).slice(0, 11)} 7${n % 10}`, date_embauche: deb, unite_org_id: unite, emploi_id: emplois[empl], etablissement_id: eta.id, manager_id: ['ATANGANA', 'BELL'].includes(nom) ? cree.find((y) => y.nom === 'NJOYA').id : null }, E);
  cree.push({ id: e.id, nom, type, deb, sal, empl, em }); n++;
}
const contrats = { 'CDD': (x) => ({ date_fin: x.nom === 'ESSOMBA' ? d(45) : x.nom === 'MANGA' ? d(20) : d(300) }), 'essai': () => ({ date_fin: d(25) }), 'CDI': () => ({}) };
for (const x of cree) {
  const k = await mk('POST', `/employes/${x.id}/contrats`, { type: x.type, date_debut: x.deb, salaire_base: x.sal, emploi_id: emplois[x.empl], temps_travail_hebdo: 40, ...contrats[x.type](x) }, E);
  await mk('POST', `/contrats/${k.id}/activer`, {}, E).catch?.(() => {});
}
const roles = await mk('GET', '/acces/roles', undefined, E);
const acc = [];
const byNom = (nm) => cree.find((x) => x.nom === nm).id;
for (const [role, email, empNom, libelle] of [['administrateur', 'administrateur@littoral-logistique.cm', 'FOTSO', 'Administrateur'], ['rh', 'rh@littoral-logistique.cm', 'NGO BAYIHA', 'RH'], ['paie', 'paie@littoral-logistique.cm', 'FOTSO', 'Paie'], ['manager', 'manager@littoral-logistique.cm', 'NJOYA', 'Manager (équipe Transit)'], ['employe', 'employe@littoral-logistique.cm', 'ONANA', 'Employé (chauffeur)']]) {
  const p = pw(); await mk('POST', '/acces/utilisateurs', { email, mot_de_passe: p, roles: [roles.find((r) => r.code === role).id], employe_id: role === 'administrateur' ? null : byNom(empNom) }, E);
  acc.push([email, libelle, p]);
}
fs.writeFileSync(process.env.ACCESS_OUT ?? '/tmp/work/access-user.txt', JSON.stringify({ entreprise: CODE, acc, ids: { E, n: cree.length } }));
console.log('OK', cree.length, 'employés');
