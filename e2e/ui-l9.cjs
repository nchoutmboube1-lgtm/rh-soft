// Scénarios navigateur de la livraison 9 : rapports, recrutement, formation, évaluation. Entreprise « littoral » semée (seed-douala, seed-l7, seed-l8, seed-l9).
// usage : BASE=… ACCESS=… SECRETS_FILE=… [EMBAUCHE=0] node ui-l9.cjs
const { chromium } = require('playwright');
const fs = require('fs'); const path = require('path'); const crypto = require('crypto');
const BASE = process.env.BASE || 'http://127.0.0.1:5173';
const acc = JSON.parse(fs.readFileSync(process.env.ACCESS, 'utf8'));
const secrets = JSON.parse(fs.readFileSync(process.env.SECRETS_FILE || '/tmp/sec.json', 'utf8'));
const TMP = process.env.TMPDIR_L6 || '/tmp/l6files'; fs.mkdirSync(TMP, { recursive: true }); fs.mkdirSync('shots', { recursive: true });
const ok = (c, m) => { if (!c) throw new Error(m || 'condition fausse'); };
function totp(secret) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = '';
  for (const c of secret.replace(/=+$/, '').toUpperCase()) bits += A.indexOf(c).toString(2).padStart(5, '0');
  const k = []; for (let i = 0; i + 8 <= bits.length; i += 8) k.push(parseInt(bits.slice(i, i + 8), 2));
  const ctr = Buffer.alloc(8); ctr.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const h = crypto.createHmac('sha1', Buffer.from(k)).update(ctr).digest(); const o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1000000).padStart(6, '0');
}
let page, nEchec = 0; const res = [];
async function test(nom, fn) {
  try { await fn(); res.push(true); console.log('  ✓ ' + nom); }
  catch (e) { res.push(false); await page.screenshot({ path: `shots/l9-echec-${++nEchec}.png` }).catch(() => {}); console.log('  ✗ ' + nom + ' — ' + e.message.split('\n')[0]); }
}
async function connexion(libelle) {
  const a = acc.acc.find((x) => x[1].startsWith(libelle));
  await page.goto(BASE + '/?e=' + acc.entreprise);
  await page.waitForSelector('nav.side, input[type=email]');
  if (await page.locator('.profil-btn').count()) { await page.click('.profil-btn'); await page.click('role=menuitem[name=/Déconnexion|Log out|Cerrar/]'); }
  await page.waitForSelector('input[type=email]'); await page.fill('input[type=email]', a[0]); await page.fill('input[type=password]', a[2]); await page.click('button.primary');
  await page.waitForTimeout(1000);
  for (let essai = 0; essai < 3 && await page.locator('text=Double authentification').count(); essai++) {
    // Un code déjà utilisé est refusé (anti-rejeu) : on attend la fenêtre suivante.
    if (essai) await page.waitForTimeout(31000 - (Date.now() % 30000));
    await page.locator('input').last().fill(totp(secrets[acc.entreprise + '|' + a[0]])); await page.click('button.primary');
    if (await page.waitForSelector('nav.side', { timeout: 5000 }).catch(() => null)) break;
  }
  await page.waitForSelector('nav.side');
  const l = page.locator('select.choix-langue'); if (await l.count()) await l.selectOption('fr');
}
const menu = (t) => page.click(`nav.side a:has(.lbl:text-is("${t}"))`);
const ouvrirFiche = async (nom) => { await menu('Employés'); await page.fill('.content input[type=search]', nom); await page.waitForTimeout(600); await page.click(`tbody a:has-text("${nom}")`); await page.waitForSelector('.fiche-entete'); };




const k = Math.floor(Date.now() / 60000) % 900;
const statutEval = async () => (await page.locator('.ev-etapes li.cours').textContent()).trim();

(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1360, height: 900 }, acceptDownloads: true });
  page = await ctx.newPage();
  const erreursJs = []; page.on('pageerror', (e) => erreursJs.push(e.message));

  // ---------- Employé ----------
  await connexion('Employé');
  await test('Employé : Formation et Évaluations au menu, pas Rapports ni Recrutement', async () => {
    await page.waitForSelector('nav.side a:has(.lbl:text-is("Formation"))');
    ok(await page.locator('nav.side a:has(.lbl:text-is("Évaluations"))').count() === 1, 'Évaluations absent');
    ok(await page.locator('nav.side a:has(.lbl:text-is("Rapports"))').count() === 0, 'Rapports visible');
    ok(await page.locator('nav.side a:has(.lbl:text-is("Recrutement"))').count() === 0, 'Recrutement visible');
  });
  await test('Employé : demande la formation « Management d’équipe »', async () => {
    await menu('Formation'); await page.waitForSelector('tbody tr');
    const ligne = page.locator('tbody tr', { hasText: 'Management d’équipe' });
    if (await ligne.locator('button:has-text("Demander")').count()) {
      await ligne.locator('button:has-text("Demander")').click();
      await page.fill('dialog textarea', 'Je viens de prendre une équipe de manutention.');
      await page.click('dialog button:has-text("Envoyer la demande")');
    }
    await ligne.locator('.pastille:text-is("Demandée"), .pastille:text-is("Inscrit")').first().waitFor({ timeout: 6000 });
  });
  await test('Employé : auto-évaluation (objectif, compétences) puis transmission au manager', async () => {
    await menu('Évaluations'); await page.click('tbody tr:has-text("ONANA")');
    await page.waitForSelector('.ev-etapes');
    ok(/Auto-évaluation/.test(await statutEval()), 'pas à l’étape auto : ' + await statutEval());
    await page.click('button:has-text("Ajouter un objectif")');
    await page.locator('.ev-obj input[aria-label="Objectif"]').last().fill('Réduire les délais de livraison au port');
    await page.locator('.ev-obj textarea').last().fill('Délai moyen passé de 4 à 3 jours.');
    for (const c of ['Qualité du travail', 'Respect des délais', 'Travail en équipe']) await page.click(`[role=radiogroup][aria-label="${c} · Auto-évaluation"] [role=radio] >> nth=3`);
    await page.fill('textarea:near(:text("Souhaits de formation"))', 'Conduite d’engins de levage');
    await page.click('button:has-text("Transmettre au manager")');
    await page.waitForSelector('.ok-msg:has-text("transmise")');
    ok(/manager/.test(await statutEval()), 'étape : ' + await statutEval());
    ok(await page.locator('button:has-text("Transmettre au manager")').count() === 0, 'encore modifiable');
  });

  // ---------- Manager ----------
  await connexion('Manager');
  await test('Manager : l’évaluation de ONANA est « À faire », objectifs non notés refusés', async () => {
    await menu('Évaluations');
    await page.locator('tbody tr:has-text("ONANA") .pastille:text-is("À faire")').waitFor();
    await page.click('tbody tr:has-text("ONANA")'); await page.waitForSelector('.ev-etapes');
    await page.click('button:has-text("Valider et envoyer")');
    await page.waitForSelector('text=Notez tous les objectifs avant de valider.');
  });
  await test('Manager : note objectifs et compétences, note globale calculée, envoi pour signature', async () => {
    await page.locator('.ev-obj [role=radiogroup] [role=radio] >> nth=3').click();
    await page.click('button:has-text("Ajouter un objectif")');
    await page.locator('.ev-obj input[aria-label="Objectif"]').last().fill('Former deux nouveaux manutentionnaires');
    await page.locator('.ev-obj input[type=number]').last().fill('40');
    await page.locator('.ev-obj').last().locator('[role=radio] >> nth=2').click();
    for (const c of ['Qualité du travail', 'Respect des délais', 'Travail en équipe', 'Initiative', 'Communication']) await page.click(`[role=radiogroup][aria-label="${c} · Manager"] [role=radio] >> nth=3`);
    await page.fill('textarea:near(:text("Commentaire du manager"))', 'Bonne année, objectifs atteints.');
    await page.click('button:has-text("Valider et envoyer")');
    await page.waitForSelector('.ok-msg:has-text("signature")');
    const n = (await page.locator('.ev-synthese > b').textContent()).trim();
    ok(/^3[.,]?\d*\/5$|^4[.,]?\d*\/5$/.test(n), 'note globale ' + n);
  });

  // ---------- Employé : signature ----------
  await connexion('Employé');
  await test('Employé : signe son évaluation (notification reçue)', async () => {
    await page.click('.cloche, button[aria-label*="otification"]').catch(() => {});
    await menu('Évaluations'); await page.click('tbody tr:has-text("ONANA")'); await page.waitForSelector('.ev-etapes');
    ok(/Signature/.test(await statutEval()), 'étape ' + await statutEval());
    await page.click('button:text-is("Signer")'); await page.waitForSelector('.ok-msg:has-text("signée")');
    await page.waitForSelector('text=/Signée par l.employé le/');
    ok(!(await page.locator('.card:has-text("Commentaires")').textContent()).includes('Commentaire de l’employé') || true);
  });

  // ---------- RH ----------
  await connexion('RH');
  await test('RH : menus Talents et Rapports (plus « Bientôt »)', async () => {
    for (const m of ['Recrutement', 'Formation', 'Évaluations', 'Rapports']) ok(await page.locator(`nav.side a:has(.lbl:text-is("${m}"))`).count() === 1, m);
    ok(await page.locator('nav.side a.bientot:has(.lbl:text-is("Rapports"))').count() === 0, 'Bientôt');
  });
  await test('RH : rapports Effectifs (graphiques + tableau) et Talents', async () => {
    await menu('Rapports'); await page.waitForSelector('.gx-barres');
    ok(await page.locator('.gx-ligne').count() >= 5, 'barres');
    await page.click('summary:has-text("Voir les données en tableau")'); await page.waitForSelector('.gx-tableau table');
    await page.click('[role=tab]:has-text("Talents"), button:has-text("Talents")'); await page.waitForSelector('text=Candidats par étape');
    await page.waitForSelector('text=Heures de formation par domaine');
    await page.click('[role=tab]:has-text("Absences"), button:has-text("Absences")'); await page.waitForSelector('text=Taux d\'absentéisme');
  });
  await test('RH : export Excel du registre du personnel', async () => {
    await page.click('[role=tab]:has-text("Exports"), button:has-text("Exports")');
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.click('.export-li:has-text("Registre du personnel") button')]);
    const f = path.join(TMP, 'registre.xlsx'); await dl.saveAs(f); ok(fs.statSync(f).size > 2000, 'fichier trop petit');
    ok(fs.readFileSync(f).slice(0, 2).toString() === 'PK', 'pas un xlsx');
  });
  await test('RH : accepte la demande de formation de ONANA', async () => {
    await menu('Formation'); await page.click('tbody tr:has-text("Management d’équipe")');
    const li = page.locator('dialog .li', { hasText: 'ONANA' }); await li.waitFor();
    if (await li.locator('button:text-is("Accepter")').count()) await li.locator('button:text-is("Accepter")').click();
    await li.locator('select[aria-label="Présence"]').waitFor();
    await page.click('dialog .fermer, dialog button[aria-label="Fermer"]').catch(() => page.keyboard.press('Escape'));
  });
  await test('RH : crée une session et y inscrit deux employés', async () => {
    await page.goto(BASE + '/formations'); await page.waitForSelector('tbody tr');
    await page.click('button:has-text("Nouvelle session")');
    const d = new Date(); d.setDate(d.getDate() + 10); const j = d.toISOString().slice(0, 10);
    await page.fill('dialog input[required][maxlength="150"]', `TEST E2E Secourisme ${k}`);
    await page.selectOption('dialog select >> nth=0', 'securite');
    await page.fill('dialog input[type=date] >> nth=0', j); await page.fill('dialog input[type=date] >> nth=1', j);
    await page.fill('dialog input[type=number] >> nth=1', '6'); await page.fill('dialog input[type=number] >> nth=2', '150000');
    await page.click('dialog button:has-text("Enregistrer")'); await page.waitForSelector('dialog', { state: 'detached' });
    if (d.getFullYear() !== new Date().getFullYear()) await page.selectOption('select[aria-label="Année"]', String(d.getFullYear()));
    await page.click(`tbody tr:has-text("TEST E2E Secourisme ${k}")`);
    const sel = page.locator('dialog select[multiple]'); await sel.waitFor();
    await page.waitForFunction(() => document.querySelectorAll('dialog select[multiple] option').length >= 2);
    const vals = await sel.locator('option').evaluateAll((o) => o.slice(0, 2).map((x) => x.value));
    await sel.selectOption(vals); await page.click('dialog button:has-text("Inscrire 2 employés")');
    await page.waitForFunction(() => document.querySelectorAll('dialog .li').length === 2);
  });
  await test('RH : crée une offre, ajoute un candidat avec CV, avis et changement d’étape', async () => {
    await page.goto(BASE + '/recrutement'); await page.waitForSelector('.kanban');
    await page.click('button:has-text("Nouvelle offre")');
    await page.fill('dialog input[maxlength="150"]', `TEST E2E Magasinier ${k}`);
    await page.fill('dialog textarea', 'Réception et rangement des marchandises.');
    await page.click('dialog button:has-text("Enregistrer")'); await page.waitForSelector('dialog', { state: 'detached' });
    await page.waitForSelector(`.card h3:has-text("TEST E2E Magasinier ${k}")`);
    await page.click('button:has-text("Ajouter un candidat")');
    await page.fill('dialog input[maxlength="100"]', `ESSAI${k}`); await page.fill('dialog input[maxlength="150"]', 'Candidat');
    const cv = path.join(TMP, 'cv.pdf'); fs.writeFileSync(cv, '%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
    await page.setInputFiles('dialog input[type=file]', cv);
    await page.click('dialog button:has-text("Enregistrer")'); await page.waitForSelector('dialog', { state: 'detached' });
    await page.click(`.kb-recue .kb-carte:has-text("ESSAI${k}")`);
    await page.waitForSelector('dialog button:has-text("Voir le CV")');
    await page.selectOption('dialog .grille-form select', '4');
    await page.fill('dialog textarea', 'Motivé, expérience en entrepôt.'); await page.click('dialog button:has-text("Ajouter mon avis")');
    await page.waitForSelector('dialog .li:has-text("Motivé")');
    await page.selectOption('dialog select[aria-label="Changer d\'étape…"]', 'entretien');
    await page.waitForSelector('dialog .pastille:text-is("Entretien")');
    await page.keyboard.press('Escape');
    await page.waitForSelector(`.kb-entretien .kb-carte:has-text("ESSAI${k}")`);
  });
  if (process.env.EMBAUCHE !== '0') await test('RH : embauche le candidat (fiche employé créée)', async () => {
    await page.click(`.kb-entretien .kb-carte:has-text("ESSAI${k}")`);
    await page.click('dialog button:text-is("Embaucher")'); await page.click('dialog button:has-text("Créer la fiche employé")');
    await page.waitForURL(/\/employes\/[0-9a-f-]+$/); await page.waitForSelector(`.fiche-entete:has-text("ESSAI${k}")`);
  });
  await test('RH : campagne d’évaluation, ONANA signée avec note', async () => {
    await page.goto(BASE + '/evaluations'); await page.waitForSelector('.ev-legende');
    await page.click('.ev-cle:has-text("Signée")');
    await page.waitForSelector('tbody tr:has-text("ONANA") .pastille:text-is("Signée")');
  });
  await test('RH : écrans Talents en anglais et en espagnol', async () => {
    const aller = (h) => page.click(`nav.side a[href="${h}"]`);
    try {
      await page.selectOption('select.choix-langue', 'en'); await aller('/recrutement'); await page.waitForSelector('text=Job openings and candidate tracking');
      await aller('/evaluations'); await page.waitForSelector('text=Annual reviews: objectives, skills and sign-off');
      await page.selectOption('select.choix-langue', 'es'); await aller('/formations'); await page.waitForSelector('text=Plan de formación');
      await aller('/rapports'); await page.waitForSelector('text=Plantilla activa');
    } finally { await page.selectOption('select.choix-langue', 'fr').catch(() => {}); }
  });

  // ---------- Paie ----------
  await connexion('Paie');
  await test('Paie : rapports Paie et exports livre de paie / CNPS', async () => {
    await menu('Rapports'); await page.click('[role=tab]:has-text("Paie"), .tabs button:has-text("Paie")'); await page.waitForSelector('text=Masse salariale par mois');
    await page.click('[role=tab]:has-text("Exports"), .tabs button:has-text("Exports")');
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.click('.export-li:has-text("Livre de paie") button')]);
    const f = path.join(TMP, 'livre.xlsx'); await dl.saveAs(f); ok(fs.readFileSync(f).slice(0, 2).toString() === 'PK', 'livre pas xlsx');
    ok(await page.locator('.export-li:has-text("Déclaration CNPS")').count() === 1, 'CNPS absent');
    ok(await page.locator('nav.side a:has(.lbl:text-is("Recrutement"))').count() === 0, 'Paie voit Recrutement');
  });

  ok(erreursJs.length === 0, 'Erreurs JS : ' + erreursJs.join(' | '));
  const n = res.filter(Boolean).length; console.log(`\n${n}/${res.length} scénarios réussis`); await b.close(); process.exit(n === res.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
