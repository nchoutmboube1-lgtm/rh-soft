// Données de démonstration de la livraison 9 (recrutement, formation, évaluation) pour « littoral ». Idempotent.
// usage : BASE=… ACCESS=fichier.json SECRETS_FILE=… node seed-l9.js
import { client, ok } from './lib.js';
import fs from 'node:fs';
const BASE = process.env.BASE;
const acc = JSON.parse(fs.readFileSync(process.env.ACCESS, 'utf8'));
const c = client(BASE);
const admin = acc.acc.find((a) => a[1] === 'Administrateur');
const lg = await c.login({ entreprise: acc.entreprise, email: admin[0], mdp: admin[2] }); ok(lg.ok, 'login admin ' + JSON.stringify(lg).slice(0, 200));
const api = async (m, p, b) => { const r = await c.raw(m, p, { token: lg.token, body: b }); ok(r.status < 300, `${m} ${p} ${r.status} ${JSON.stringify(r.json).slice(0, 300)}`); return r.json; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const an = new Date().getFullYear();
const jour = (dec) => { const d = new Date(); d.setDate(d.getDate() + dec); return d.toISOString().slice(0, 10); };

// --- Recrutement ---
const offres = [
  { intitule: 'Comptable confirmé', type_contrat: 'CDI', nb_postes: 1, lieu: 'Douala', statut: 'ouverte', date_limite: jour(30), description: 'Tenue de la comptabilité générale, déclarations fiscales et sociales, rapprochements bancaires.\nBac+3 en comptabilité, 3 ans d’expérience.',
    candidats: [['MBARGA', 'Hervé', 'entretien', 'site', [[4, 'Bonne maîtrise de la fiscalité camerounaise.']]], ['NGO BIYONG', 'Clarisse', 'offre', 'cooptation', [[5, 'Excellent entretien, disponible immédiatement.'], [4, 'Références solides.']]], ['TCHAMBA', 'Serge', 'preselection', 'cabinet', []], ['EYENGA', 'Marie', 'recue', 'site', []], ['KOUAM', 'Paul', 'refuse', 'spontanee', [[2, 'Expérience insuffisante en paie.']]]] },
  { intitule: 'Chauffeur poids lourd', type_contrat: 'CDD', nb_postes: 3, lieu: 'Port de Douala', statut: 'ouverte', date_limite: jour(15), description: 'Transport de conteneurs entre le port et les entrepôts. Permis C et E exigés.',
    candidats: [['ABENA', 'Jean', 'entretien', 'reseau', [[3, 'Permis valide, peu d’expérience portuaire.']]], ['FOUDA', 'Luc', 'recue', 'site', []], ['NANA', 'Bertrand', 'preselection', 'interne', []]] },
  { intitule: 'Responsable entrepôt', type_contrat: 'CDI', nb_postes: 1, lieu: 'Bonabéri', statut: 'brouillon', description: 'Gestion des stocks et des équipes de manutention.', candidats: [] },
];
const existantes = (await api('GET', '/recrutement/offres')).offres;
for (const o of offres) {
  let off = existantes.find((x) => x.intitule === o.intitule);
  if (!off) { const { candidats, ...d } = o; off = await api('POST', '/recrutement/offres', d); }
  const deja = (await api('GET', `/recrutement/offres/${off.id}/candidats`)).candidats;
  for (const [nom, prenoms, etape, source, avis] of o.candidats) {
    if (deja.some((x) => x.nom === nom)) continue;
    const cand = await api('POST', `/recrutement/offres/${off.id}/candidats`, { nom, prenoms, source, email: `${prenoms}.${nom}`.toLowerCase().replace(/[^a-z.]/g, '') + '@exemple.cm', telephone: '+237 6' + String(70000000 + Math.floor(Math.random() * 9999999)) });
    for (const [note, commentaire] of avis) await api('POST', `/recrutement/candidats/${cand.id}/avis`, { note, commentaire });
    if (etape !== 'recue') await api('PUT', `/recrutement/candidats/${cand.id}/etape`, etape === 'refuse' ? { etape, motif_refus: 'Profil ne correspondant pas au poste' } : { etape });
    await sleep(40);
  }
}

// --- Formation ---
const emps = (await api('GET', '/employes?statut=actif&par_page=200')).data;
const ids = (...noms) => emps.filter((e) => noms.includes(e.nom)).map((e) => e.id);
const sessions = [
  { intitule: 'Sécurité portuaire et manutention', organisme: 'Port Autonome de Douala', domaine: 'securite', modalite: 'presentiel', date_debut: `${an}-03-10`, date_fin: `${an}-03-11`, duree_heures: 14, lieu: 'Douala', cout: 450000, places: 12, statut: 'terminee', inscrits: ['ONANA', 'BELL', 'NJOYA'], presents: { ONANA: 5, BELL: 4, NJOYA: 4 } },
  { intitule: 'Excel avancé pour la paie', organisme: 'CIFOR Formation', domaine: 'informatique', modalite: 'mixte', date_debut: `${an}-06-16`, date_fin: `${an}-06-18`, duree_heures: 21, lieu: 'Akwa', cout: 600000, places: 8, statut: 'terminee', inscrits: ['FOTSO'], presents: { FOTSO: 5 } },
  { intitule: 'Management d’équipe', organisme: 'ESSEC Douala', domaine: 'management', modalite: 'presentiel', date_debut: jour(20), date_fin: jour(22), duree_heures: 21, lieu: 'Douala', cout: 900000, places: 10, statut: 'planifiee', inscrits: ['NJOYA'] },
  { intitule: 'Réglementation douanière CEMAC', organisme: 'Cabinet Douanes Conseil', domaine: 'reglementaire', modalite: 'distanciel', date_debut: jour(40), date_fin: jour(40), duree_heures: 7, cout: 250000, places: 15, statut: 'planifiee', inscrits: [] },
];
const fexist = (await api('GET', `/formations?annee=${an}`)).formations;
for (const s of sessions) {
  let f = fexist.find((x) => x.intitule === s.intitule);
  const { inscrits, presents, ...d } = s;
  if (!f) {
    // Une session terminée ne prend plus d'inscriptions : on la crée planifiée, on inscrit, puis on la termine.
    f = await api('POST', '/formations', { ...d, statut: 'planifiee' });
    const ins = ids(...inscrits);
    let det = ins.length ? await api('POST', `/formations/${f.id}/inscriptions`, { employe_ids: ins }) : null;
    if (presents && det) {
      for (const i of det.inscriptions) await api('PUT', `/formations/inscriptions/${i.id}`, { statut: 'present', satisfaction: presents[i.employe?.nom] ?? 4 });
    }
    if (d.statut !== 'planifiee') await api('PUT', `/formations/${f.id}`, d);
  }
}

// --- Évaluation : une campagne annuelle ouverte ---
const camps = (await api('GET', '/evaluations/campagnes')).campagnes;
if (!camps.some((x) => x.annee === an)) await api('POST', '/evaluations/campagnes', { intitule: `Entretiens annuels ${an}`, annee: an, date_debut: jour(-5), date_fin: `${an}-12-31` });
console.log('seed-l9 ok');
