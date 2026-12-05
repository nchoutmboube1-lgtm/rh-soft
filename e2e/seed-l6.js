// Données de démonstration de la livraison 6 (CV et documents) pour l'entreprise « littoral ». Idempotent.
// usage : BASE=… ACCESS=fichier.json SECRETS_FILE=… node seed-l6.js   (ACCESS : {entreprise, acc:[[email, libellé, mdp]]})
import { client, ok } from './lib.js';
import fs from 'node:fs';
const BASE = process.env.BASE;
const acc = JSON.parse(fs.readFileSync(process.env.ACCESS, 'utf8'));
const c = client(BASE);
const admin = acc.acc.find((a) => a[1] === 'Administrateur');
const lg = await c.login({ entreprise: acc.entreprise, email: admin[0], mdp: admin[2] }); ok(lg.ok, 'login admin ' + JSON.stringify(lg).slice(0, 200));
const tok = lg.token;
const api = async (m, p, b) => { const r = await c.raw(m, p, { token: tok, body: b }); ok(r.status < 300, `${m} ${p} ${r.status} ${JSON.stringify(r.json).slice(0, 200)}`); return r.json; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// PDF minimal d'une page avec un titre.
function pdf(titre) {
  const txt = titre.normalize('NFD').replace(/[^\x20-\x7e]/g, '');
  const flux = `BT /F1 20 Tf 60 760 Td (${txt}) Tj 0 -30 Td /F1 11 Tf (Document de demonstration - Littoral Logistique SARL) Tj ET`;
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${flux.length} >>\nstream\n${flux}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let s = '%PDF-1.4\n'; const off = [];
  objs.forEach((o, i) => { off.push(s.length); s += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = s.length;
  s += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + off.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return Buffer.from(s, 'latin1');
}
async function envoyer(chemin, champs, nomFichier, contenu) {
  const fd = new FormData();
  fd.append('fichier', new Blob([contenu], { type: 'application/pdf' }), nomFichier);
  for (const [k, v] of Object.entries(champs)) fd.append(k, v);
  const r = await fetch(BASE + '/api/v1' + chemin, { method: 'POST', headers: { Accept: 'application/json', Authorization: `Bearer ${tok}` }, body: fd });
  const texte = await r.text();
  ok(r.status < 300, `POST ${chemin} ${r.status} ${texte.slice(0, 200)}`);
  return JSON.parse(texte);
}

const emps = (await api('GET', '/employes?par_page=100')).data;
const par = (nom) => emps.find((e) => e.nom === nom);
const plan = {
  'NGO BAYIHA': { resume: "Douze ans en ressources humaines dans la logistique portuaire. Pilote le recrutement, la paie et les relations sociales d'une équipe de 17 employés.",
    lignes: [['experience', 'Chargée RH', 'Bolloré Transport & Logistics, Douala', '2014-01-06', '2020-02-28', null, 'Recrutement des équipes portuaires, suivi CNPS.'], ['formation', 'Master en gestion des ressources humaines', 'Université de Douala (ESSEC)', '2011-09-01', '2013-07-15'],
      ['certification', 'Droit du travail OHADA', 'Barreau du Cameroun', '2019-03-01', '2019-03-31'], ['competence', 'Recrutement', null, null, null, 5], ['competence', 'Droit du travail', null, null, null, 4], ['competence', 'Paie Cameroun', null, null, null, 4], ['competence', 'Excel', null, null, null, 3],
      ['langue', 'Français', null, null, null, 5], ['langue', 'Anglais', null, null, null, 4], ['langue', 'Duala', null, null, null, 3]] },
  'NJOYA': { resume: 'Déclarant en douane expérimenté, spécialiste du dédouanement des conteneurs au Port autonome de Douala.',
    lignes: [['experience', 'Agent de transit', 'SDV Cameroun, Douala', '2012-03-01', '2018-04-30'], ['formation', 'BTS Transport et logistique', 'IUT de Douala', '2009-09-01', '2011-06-30'],
      ['certification', 'Agrément de commissionnaire en douane', 'Direction générale des douanes', '2016-05-01', null], ['competence', 'Dédouanement', null, null, null, 5], ['competence', 'SYDONIA', null, null, null, 5], ['competence', 'Encadrement', null, null, null, 3], ['competence', 'Excel', null, null, null, 4],
      ['langue', 'Français', null, null, null, 5], ['langue', 'Anglais', null, null, null, 3]] },
  'ATANGANA': { lignes: [['competence', 'Dédouanement', null, null, null, 4], ['competence', 'SYDONIA', null, null, null, 3], ['langue', 'Français', null, null, null, 5], ['langue', 'Anglais', null, null, null, 4]] },
  'ONANA': { lignes: [['certification', 'Permis poids lourd (C et CE)', 'Ministère des Transports', '2015-06-01', null], ['competence', 'Conduite poids lourd', null, null, null, 5], ['competence', 'Mécanique de base', null, null, null, 3], ['langue', 'Français', null, null, null, 5], ['langue', 'Ewondo', null, null, null, 5]] },
  'KAMGA': { lignes: [['formation', 'DSCG', 'Ordre des experts-comptables', '2015-09-01', '2018-07-01'], ['competence', 'Comptabilité SYSCOHADA', null, null, null, 5], ['competence', 'Excel', null, null, null, 5], ['langue', 'Français', null, null, null, 5], ['langue', 'Anglais', null, null, null, 3]] },
};
for (const [nom, p] of Object.entries(plan)) {
  const e = par(nom); if (!e) continue;
  const cv = await api('GET', `/employes/${e.id}/cv`);
  if (cv.lignes.length === 0) {
    for (const [type, titre, organisme, date_debut, date_fin, niveau, description] of p.lignes) {
      await api('POST', `/employes/${e.id}/cv/lignes`, { type, titre, organisme, date_debut, date_fin, niveau, description });
      await sleep(80);
    }
  }
  if (p.resume && !cv.resume) await api('PUT', `/employes/${e.id}/cv`, { resume: p.resume });
}
const d = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const docs = {
  'NGO BAYIHA': [['contrats', 'Contrat CDI'], ['identite', "Carte nationale d'identité", d(420)], ['diplomes', 'Master GRH']],
  'NJOYA': [['contrats', 'Contrat CDI'], ['contrats', 'Avenant n° 1 · promotion'], ['identite', "Carte nationale d'identité", d(40)], ['diplomes', 'Agrément de commissionnaire en douane', d(25)], ['attestations', 'Attestation de travail']],
  'ONANA': [['contrats', 'Contrat CDI'], ['identite', 'Permis de conduire poids lourd', d(-5)], ['medical', "Certificat d'aptitude médicale", d(150)]],
  'ATANGANA': [['contrats', 'Contrat CDI'], ['identite', 'Passeport', d(600)]],
};
for (const [nom, liste] of Object.entries(docs)) {
  const e = par(nom); if (!e) continue;
  const deja = await api('GET', `/employes/${e.id}/documents`);
  if (deja.documents.length) continue;
  for (const [dossier, titre, validite] of liste) {
    await envoyer(`/employes/${e.id}/documents`, { dossier, nom: titre, ...(validite ? { valide_jusqu_a: validite } : {}) }, titre.replace(/[^a-z0-9]+/gi, '-') + '.pdf', pdf(titre));
    await sleep(150);
  }
  if (nom === 'NJOYA') {
    const cni = (await api('GET', `/employes/${e.id}/documents`)).documents.find((x) => x.nom.startsWith('Carte'));
    await envoyer(`/documents/${cni.id}/versions`, {}, 'CNI-recto-verso.pdf', pdf("Carte nationale d'identite (recto verso)"));
  }
}
console.log('OK seed L6');
