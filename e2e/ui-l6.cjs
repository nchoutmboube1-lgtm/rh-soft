// Scénarios navigateur de la livraison 6 : documents, CV, imports. Entreprise « littoral » semée (seed-douala + seed-l6).
// usage : BASE=… ACCESS=… SECRETS_FILE=… node ui-l6.cjs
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
  catch (e) { res.push(false); await page.screenshot({ path: `shots/l6-echec-${++nEchec}.png` }).catch(() => {}); console.log('  ✗ ' + nom + ' — ' + e.message.split('\n')[0]); }
}
async function connexion(libelle) {
  const a = acc.acc.find((x) => x[1].startsWith(libelle));
  await page.goto(BASE + '/?e=' + acc.entreprise);
  await page.waitForSelector('nav.side, input[type=email]');
  if (await page.locator('.profil-btn').count()) { await page.click('.profil-btn'); await page.click('role=menuitem[name=/Déconnexion|Log out|Cerrar/]'); }
  await page.waitForSelector('input[type=email]'); await page.fill('input[type=email]', a[0]); await page.fill('input[type=password]', a[2]); await page.click('button.primary');
  await page.waitForTimeout(1000);
  if (await page.locator('text=Double authentification').count()) { await page.locator('input').last().fill(totp(secrets[acc.entreprise + '|' + a[0]])); await page.click('button.primary'); }
  await page.waitForSelector('nav.side');
  const l = page.locator('select.choix-langue'); if (await l.count()) await l.selectOption('fr');
}
const menu = (t) => page.click(`nav.side a:has(.lbl:text-is("${t}"))`);
const ouvrirFiche = async (nom) => { await menu('Employés'); await page.fill('.content input[type=search]', nom); await page.waitForTimeout(600); await page.click(`tbody a:has-text("${nom}")`); await page.waitForSelector('.fiche-entete'); };

(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1360, height: 900 }, acceptDownloads: true });
  page = await ctx.newPage();
  const erreursJs = []; page.on('pageerror', (e) => erreursJs.push(e.message));
  const pdf = path.join(TMP, 'attestation.pdf'); fs.writeFileSync(pdf, '%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
  const pdf2 = path.join(TMP, 'attestation-signee.pdf'); fs.writeFileSync(pdf2, '%PDF-1.4\n% v2\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');

  await connexion('Administrateur');
  await test('Menu : Documents, CV et Imports ne sont plus « Bientôt »', async () => {
    for (const m of ['Documents', 'CV et compétences', 'Imports et exports']) ok(!(await page.locator(`nav.side a:has(.lbl:text-is("${m}"))`).getAttribute('class') ?? '').includes('bientot'), m);
  });
  await test('Fiche : onglet Documents, dépôt d\'un fichier avec date de validité', async () => {
    await ouvrirFiche('KAMGA');
    await page.click('role=tab[name="Documents"]'); await page.waitForSelector('.docs-grille');
    await page.locator('.depot input[type=file]').setInputFiles(pdf);
    await page.waitForSelector('dialog[open]');
    await page.locator('dialog[open] input:not([type=file]):not([type=date])').fill('Attestation de travail 2026');
    await page.locator('dialog[open] select').selectOption('attestations');
    await page.locator('dialog[open] input[type=date]').fill(new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10));
    await page.click('dialog[open] button.primary'); await page.waitForSelector('dialog[open]', { state: 'detached' });
    await page.waitForSelector('tbody tr:has-text("Attestation de travail 2026")');
    ok((await page.locator('tbody tr:has-text("Attestation de travail 2026")').innerText()).includes('Expire le'), 'pastille expiration');
    ok((await page.locator('.docs-dossiers button:has-text("Attestations")').innerText()).includes('1'), 'compteur dossier');
  });
  await test('Nouvelle version puis historique des versions', async () => {
    const ligne = page.locator('tbody tr:has-text("Attestation de travail 2026")');
    await ligne.locator('button[aria-label="Nouvelle version"]').click();
    await page.locator('input[type=file][hidden]').last().setInputFiles(pdf2);
    await page.waitForSelector('tbody tr:has-text("Attestation de travail 2026") button:has-text("v2")');
    await page.click('tbody tr:has-text("Attestation de travail 2026") button:has-text("v2")');
    await page.waitForSelector('dialog[open] tbody tr >> nth=1');
    ok((await page.locator('dialog[open] tbody tr').count()) === 2, '2 versions');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('dialog[open] tbody tr').nth(1).locator('button').click()]);
    ok(/v1\.pdf$/.test(dl.suggestedFilename()), dl.suggestedFilename());
    await page.click('dialog[open] .fermer');
  });
  await test('Ouvrir un document dans un nouvel onglet', async () => {
    // Chromium sans interface n'a pas de lecteur PDF : il télécharge au lieu d'afficher. Les deux prouvent que le fichier est servi.
    const r = await new Promise((fin) => {
      const t = setTimeout(() => fin(null), 12000);
      ctx.once('page', (pg) => {
        pg.on('download', () => { clearTimeout(t); fin('download'); });
        pg.on('framenavigated', (f) => { if (f.url().startsWith('blob:')) { clearTimeout(t); fin('blob'); } });
      });
      page.locator('tbody tr:has-text("Attestation de travail 2026") button:has-text("Ouvrir")').click();
    });
    ok(r, 'ni affichage ni téléchargement');
    for (const pg of ctx.pages()) if (pg !== page) await pg.close().catch(() => {});
  });
  await test('Supprimer le document (confirmation)', async () => {
    await page.locator('tbody tr:has-text("Attestation de travail 2026") button[aria-label="Supprimer"]').click();
    await page.click('dialog[open] button.danger-plein');
    await page.waitForSelector('tbody tr:has-text("Attestation de travail 2026")', { state: 'detached' });
  });
  await test('Échéances : documents expirés ou proches de l\'expiration', async () => {
    await menu('Documents'); await page.click('role=tab[name=/Échéances/]'); await page.waitForSelector('tbody tr');
    const t = await page.locator('tbody').innerText(); ok(t.includes('Permis de conduire') && t.includes('Expiré'), t.slice(0, 200));
  });
  await test('CV : postes de l\'entreprise affichés, ajout d\'une compétence et du résumé', async () => {
    await ouvrirFiche('KAMGA'); await page.click('role=tab[name="CV"]'); await page.waitForSelector('.cv-feuille');
    ok((await page.locator('.cv-corps').innerText()).includes("Dans l'entreprise"), 'poste interne');
    await page.click('.cv-actions button:has-text("Modifier")');
    await page.click('.cv-cote h4:has-text("Compétences") button');
    await page.waitForSelector('dialog[open]'); await page.locator('dialog[open] input').first().fill('Fiscalité camerounaise');
    await page.locator('dialog[open] select').selectOption('4'); await page.click('dialog[open] button.primary');
    await page.waitForSelector('.cv-comp:has-text("Fiscalité camerounaise")');
    await page.click('.cv-resume button'); await page.waitForSelector('dialog[open]');
    await page.locator('dialog[open] textarea').fill('Comptable confirmé, dix ans en entreprise de transit.'); await page.click('dialog[open] button.primary');
    await page.waitForSelector('.cv-resume:has-text("dix ans")');
    await page.click('.cv-actions button:has-text("Terminer")');
    ok((await page.locator('.cv-outils').count()) === 0, 'outils masqués hors édition');
  });
  await test('Recherche par compétence', async () => {
    await menu('CV et compétences'); await page.fill('.content input[type=search]', 'fiscalité'); await page.waitForSelector('tbody tr');
    ok((await page.locator('tbody').innerText()).includes('KAMGA'), 'KAMGA trouvé');
  });
  await test('Export Excel des employés', async () => {
    await menu('Imports et exports');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.echange:has-text("Liste des employés") button')]);
    const p = path.join(TMP, 'export.xlsx'); await dl.saveAs(p); ok(fs.readFileSync(p).slice(0, 2).toString() === 'PK', 'xlsx');
  });
  await test('Import : modèle, fichier en erreur refusé ligne par ligne, puis fichier correct importé', async () => {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Modèle Excel")')]);
    const modele = path.join(TMP, 'modele.xlsx'); await dl.saveAs(modele); ok(fs.readFileSync(modele).slice(0, 2).toString() === 'PK', 'modele xlsx');
    const csvKo = path.join(TMP, 'import-ko.csv');
    fs.writeFileSync(csvKo, "Nom *;Prénoms *;Date d'embauche *;Code unité\nNKOULOU;Albert;31/02/2026;XXX\n;Sans nom;01/02/2026;\n");
    await page.locator('.depot input[type=file]').setInputFiles(csvKo);
    await page.waitForSelector('.erreurs-import tbody tr');
    const err = await page.locator('.erreurs-import').innerText(); ok(err.includes('date invalide') && err.includes('code inconnu') && err.includes('obligatoire'), err);
    const csvOk = path.join(TMP, 'import-ok.csv'); const s = Date.now() % 100000;
    fs.writeFileSync(csvOk, `Matricule;Nom *;Prénoms *;Date d'embauche *;Code unité;Matricule du manager\nIMP-${s};NKOULOU;Albert;02/02/2026;TRANSIT;LL007\n`);
    await page.click('button:has-text("Choisir un autre fichier")');
    await page.locator('.depot input[type=file]').setInputFiles(csvOk);
    await page.waitForSelector('button:has-text("Importer 1 lignes")'); await page.click('button:has-text("Importer 1 lignes")');
    await page.waitForSelector('.succes:has-text("1 créé")');
    await page.waitForSelector('.evt:has-text("import-ok.csv")');
    await menu('Employés'); await page.fill('.content input[type=search]', `IMP-${s}`); await page.waitForSelector('tbody tr:has-text("NKOULOU")');
  });
  await test('Rôle RH : le dossier médical n\'est pas visible', async () => {
    await connexion('RH'); await ouvrirFiche('ONANA'); await page.click('role=tab[name="Documents"]'); await page.waitForSelector('.docs-grille');
    ok(!(await page.locator('.docs-dossiers').innerText()).includes('Médical'), 'pas de dossier médical');
    ok(!(await page.locator('tbody').innerText()).includes('aptitude'), 'pas de certificat médical');
  });
  await test('Rôle employé : voit son propre dossier (médical compris) sans pouvoir déposer', async () => {
    await connexion('Employé'); await menu('Documents'); await page.waitForSelector('.docs-grille');
    const t = await page.locator('.docs-liste').innerText(); ok(t.includes('aptitude') && t.includes('Contrat CDI'), t.slice(0, 200));
    ok((await page.locator('.depot').count()) === 0, 'pas de dépôt');
  });
  await test('Rôle employé : complète son CV (langue)', async () => {
    await menu('CV et compétences'); await page.waitForSelector('.cv-feuille');
    await page.click('.cv-actions button:has-text("Modifier")'); await page.click('.cv-cote h4:has-text("Langues") button');
    await page.waitForSelector('dialog[open]'); await page.locator('dialog[open] input').first().fill('Anglais'); await page.locator('dialog[open] select').selectOption('2');
    await page.click('dialog[open] button.primary'); await page.waitForSelector('.cv-langue:has-text("Anglais")');
  });
  await test('Rôle employé : pas d\'import ni de menu Imports avec données des autres', async () => {
    ok((await page.locator('nav.side a:has(.lbl:text-is("Imports et exports"))').count()) === 1 ? (await page.goto(BASE + '/imports'), (await page.locator('text=Importer des employés').count()) === 0) : true, 'import visible');
  });
  await test('Aucune erreur JavaScript', async () => ok(erreursJs.length === 0, erreursJs.join(' | ')));
  await b.close();
  console.log(`\n${res.filter(Boolean).length}/${res.length} scénarios réussis`);
  process.exit(res.every(Boolean) ? 0 : 1);
})();
