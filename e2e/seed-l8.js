// Données de démonstration de la livraison 8 (paie) pour « littoral » : éléments fixes, variables,
// paie du mois précédent clôturée et paie du mois en cours calculée. Idempotent.
// usage : BASE=… ACCESS=fichier.json SECRETS_FILE=… node seed-l8.js
import { client, ok } from './lib.js';
import fs from 'node:fs';
const BASE = process.env.BASE;
const acc = JSON.parse(fs.readFileSync(process.env.ACCESS, 'utf8'));
const c = client(BASE);
const admin = acc.acc.find((a) => a[1] === 'Administrateur');
const lg = await c.login({ entreprise: acc.entreprise, email: admin[0], mdp: admin[2] }); ok(lg.ok, 'login admin ' + JSON.stringify(lg).slice(0, 200));
const api = async (m, p, b) => { const r = await c.raw(m, p, { token: lg.token, body: b }); ok(r.status < 300, `${m} ${p} ${r.status} ${JSON.stringify(r.json).slice(0, 300)}`); return r.json; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mois = (dec) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + dec); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const precedent = mois(-1), courant = mois(0);

const rubs = (await api('GET', '/paie/rubriques')).rubriques;
const R = (code) => rubs.find((r) => r.code === code);
const els = await api('GET', '/paie/elements');
for (const e of els.employes) {
  if (e.salaire_base === null || Object.keys(e.elements).length) continue;
  const logement = Math.round((e.salaire_base * 0.15) / 5000) * 5000;
  const transport = e.salaire_base >= 150000 ? 25000 : 15000;
  await api('PUT', `/paie/elements/${e.id}`, { elements: { [R('1200').id]: logement, [R('1300').id]: transport } });
  await sleep(40);
}
const par = (nom) => els.employes.find((e) => e.nom === nom);

async function variable(periode, nom, code, montant, quantite, commentaire) {
  const e = par(nom); if (!e) return;
  const v = await api('GET', `/paie/periodes/${periode}/variables`);
  if (v.periode.statut === 'cloturee' || v.variables.some((x) => x.employe_id === e.id && x.rubrique_id === R(code).id)) return;
  await api('POST', `/paie/periodes/${periode}/variables`, { employe_id: e.id, rubrique_id: R(code).id, montant, quantite, commentaire });
}

// Mois précédent : primes, une avance sur salaire, puis calcul et clôture.
const pp = await api('GET', `/paie/periodes/${precedent}`);
if (pp.periode.statut !== 'cloturee') {
  await variable(precedent, 'FOTSO', '1400', 75000, null, 'Objectifs du trimestre');
  await variable(precedent, 'NJOYA', '1400', 40000, null, 'Dossiers transit');
  await variable(precedent, 'ONANA', '3900', 30000, null, 'Avance du 15');
  const calc = await api('POST', `/paie/periodes/${precedent}/calculer`);
  ok(calc.calcules > 0, 'calcul mois précédent');
  await api('POST', `/paie/periodes/${precedent}/cloturer`);
}
// Mois en cours : prime, avance de congé sur un congé validé, calcul (non clôturé).
const pc = await api('GET', `/paie/periodes/${courant}`);
if (pc.periode.statut !== 'cloturee') {
  await variable(courant, 'NJOYA', '1400', 40000, null, 'Dossiers transit');
  await variable(courant, 'BELL', '3900', 20000, null, 'Avance du 15');
  const conges = await api('GET', `/paie/periodes/${courant}/conges`);
  const v = await api('GET', `/paie/periodes/${courant}/variables`);
  for (const cg of conges.slice(0, 1)) {
    if (!v.variables.some((x) => x.employe_id === cg.employe_id && x.rubrique_id === R('1500').id)) await api('POST', `/paie/periodes/${courant}/avance-conge`, { conge_id: cg.id });
  }
  const calc = await api('POST', `/paie/periodes/${courant}/calculer`);
  console.log('calcul', courant, calc.calcules, 'bulletins', calc.erreurs.length ? JSON.stringify(calc.erreurs) : '');
}
console.log('seed-l8 ok', precedent, courant);
