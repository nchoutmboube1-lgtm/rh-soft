// Données de démonstration de la livraison 7 (planning, pointages, congés, feuilles de temps) pour « littoral ». Idempotent.
// usage : BASE=… ACCESS=fichier.json SECRETS_FILE=… node seed-l7.js
import { client, ok } from './lib.js';
import fs from 'node:fs';
const BASE = process.env.BASE;
const acc = JSON.parse(fs.readFileSync(process.env.ACCESS, 'utf8'));
const c = client(BASE);
const admin = acc.acc.find((a) => a[1] === 'Administrateur');
const lg = await c.login({ entreprise: acc.entreprise, email: admin[0], mdp: admin[2] }); ok(lg.ok, 'login admin ' + JSON.stringify(lg).slice(0, 200));
const api = async (m, p, b) => { const r = await c.raw(m, p, { token: lg.token, body: b }); ok(r.status < 300, `${m} ${p} ${r.status} ${JSON.stringify(r.json).slice(0, 300)}`); return r.json; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const iso = (d) => d.toISOString().slice(0, 10);
const jour = (base, n) => { const d = new Date(base + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const auj = iso(new Date());
const lundi = (() => { const d = new Date(auj + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return iso(d); })();

const emps = (await api('GET', '/employes?statut=actif&par_page=200')).data;
const par = (nom) => emps.find((e) => e.nom === nom);
const NJOYA = par('NJOYA'), ONANA = par('ONANA'), FOTSO = par('FOTSO'), ATANGANA = par('ATANGANA'), BELL = par('BELL'), NGO = par('NGO BAYIHA');

// Organigramme : le chauffeur rejoint l'équipe Transit ; le chef Transit rend compte au directeur général.
const rattacher = async (e, m) => { if (e && m && !e.manager_id) { const f = await api('GET', `/employes/${e.id}`); await api('PUT', `/employes/${e.id}`, { nom: f.nom, prenoms: f.prenoms, date_embauche: f.date_embauche, manager_id: m.id }); } };
await rattacher(ONANA, NJOYA);
await rattacher(NJOYA, FOTSO);

// Planning de la semaine en cours et de la suivante.
const horaires = { NJOYA: ['journee'], ATANGANA: ['matin', 'soir'], BELL: ['soir', 'matin'], ONANA: ['matin'] };
for (const e of emps) {
  const cycle = horaires[e.nom] ?? ['journee'];
  for (const [s, k] of [[lundi, 0], [jour(lundi, 7), 1]]) {
    const h = cycle[k % cycle.length];
    await api('PUT', '/temps/affectations', { employe_id: e.id, jours: [0, 1, 2, 3, 4].map((i) => jour(s, i)), horaire: h });
    if (['ATANGANA', 'ONANA'].includes(e.nom)) await api('PUT', '/temps/affectations', { employe_id: e.id, jours: [jour(s, 5)], horaire: 'matin' });
    if (e.nom === 'KAMGA' && k === 1) await api('PUT', '/temps/affectations', { employe_id: e.id, jours: [jour(s, 2)], horaire: 'formation' });
    await sleep(40);
  }
}
// Pointages des jours écoulés de la semaine (quelques retards).
const debut = { matin: [7, 0], soir: [13, 0], journee: [8, 0] };
let n = 0;
for (const e of emps) {
  const cycle = horaires[e.nom] ?? ['journee'];
  const [hh, mm] = debut[cycle[0]] ?? [8, 0];
  for (let i = 0; i < 5; i++) {
    const j = jour(lundi, i);
    if (j > auj) break;
    n++;
    const retard = (e.nom === 'BELL' && i === 2) || (e.nom === 'ONANA' && i === 3) ? 25 : -(n % 9);
    const t = hh * 60 + mm + retard;
    const f = t + 8 * 60 + (n % 3) * 10;
    const hm = (x) => `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;
    await api('POST', '/temps/pointages', { employe_id: e.id, jour: j, arrivee: hm(t), depart: hm(f) });
    await sleep(30);
  }
}

// Congés : un validé, deux en attente du manager.
async function conge(e, type, du, au, commentaire, valider) {
  if (!e) return;
  const deja = await api('GET', `/conges?employe_id=${e.id}`);
  if (deja.some((x) => x.date_debut.slice(0, 10) === du)) return;
  const cg = await api('POST', '/conges', { employe_id: e.id, type, date_debut: du, date_fin: au, commentaire });
  for (let i = 0; valider && i < 4; i++) {
    const d = await api('GET', `/demandes/${cg.demande_id}`);
    if (d.statut !== 'en_attente') break;
    await api('POST', `/demandes/${cg.demande_id}/valider`, { commentaire: i === 0 ? 'Accordé' : null });
  }
}
await conge(ATANGANA, 'annuel', jour(lundi, 9), jour(lundi, 11), 'Mariage d’un proche à Yaoundé', true);
await conge(NGO, 'maladie', jour(lundi, 1), jour(lundi, 2), 'Certificat médical remis', true);
await conge(BELL, 'permission', jour(lundi, 14), jour(lundi, 15), 'Déménagement', false);
await conge(ONANA, 'annuel', jour(lundi, 21), jour(lundi, 31), 'Fêtes de fin d’année en famille à Kribi.', false);

// Feuilles de temps : semaine dernière soumise (une avec heures sup.), semaine en cours en brouillon.
async function feuille(e, semaine, lignes, soumettre) {
  if (!e) return;
  const f = await api('GET', `/temps/feuille?employe_id=${e.id}&semaine=${semaine}`);
  if (f.statut !== 'nouvelle') return;
  const auto = f.lignes.filter((l) => l.auto);
  const s = await api('PUT', '/temps/feuille', { employe_id: e.id, semaine, lignes: [...auto, ...lignes] });
  if (soumettre) await api('POST', `/temps/feuilles/${s.id}/soumettre`);
}
const prec = jour(lundi, -7);
await feuille(ATANGANA, prec, [{ activite: 'Dédouanement conteneurs', sous: 'Port autonome de Douala', heures: [9, 9, 8, 9, 9, 4, 0] }, { activite: 'Saisie SYDONIA', sous: 'Bureau', heures: [0, 0, 1, 0, 0, 0, 0] }], true);
await feuille(BELL, prec, [{ activite: 'Dédouanement conteneurs', sous: 'Port autonome de Douala', heures: [8, 8, 8, 8, 8, 0, 0] }], true);
await feuille(ONANA, lundi, [{ activite: 'Livraisons Douala – Edéa', sous: 'Camion LT-452', heures: [8, 7, 8, 6, 0, 0, 0] }, { activite: 'Entretien du véhicule', sous: 'Garage', heures: [0, 1, 0, 2, 0, 0, 0] }], false);
console.log('OK seed L7', { lundi, employes: emps.length });
