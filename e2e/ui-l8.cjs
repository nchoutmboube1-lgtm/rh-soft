// Scénarios navigateur de la livraison 8 : rubriques, simulation, paie et bulletins, espace employé. Entreprise « littoral » semée (seed-douala, seed-l7, seed-l8).
// usage : BASE=… ACCESS=… SECRETS_FILE=… node ui-l8.cjs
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
  catch (e) { res.push(false); await page.screenshot({ path: `shots/l8-echec-${++nEchec}.png` }).catch(() => {}); console.log('  ✗ ' + nom + ' — ' + e.message.split('\n')[0]); }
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
const pdfOuvert = () => new Promise((fin) => {
  const t = setTimeout(() => fin(null), 12000);
  page.context().once('page', (pg) => {
    pg.on('download', () => { clearTimeout(t); fin('download'); });
    pg.on('framenavigated', (f) => { if (f.url().startsWith('blob:')) { clearTimeout(t); fin('blob'); } });
  });
});
const fermerOnglets = async () => { for (const pg of page.context().pages()) if (pg !== page) await pg.close().catch(() => {}); };

(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1360, height: 900 }, acceptDownloads: true });
  page = await ctx.newPage();
  const erreursJs = []; page.on('pageerror', (e) => erreursJs.push(e.message));

  await connexion('Paie');
  await test('Paie : menu Paie et bulletins, Simulation, Rubriques disponibles (plus « Bientôt »)', async () => {
    for (const m of ['Paie et bulletins', 'Simulation', 'Rubriques']) {
      const a = page.locator(`nav.side a:has(.lbl:text-is("${m}"))`); ok(await a.count() === 1, m); ok(!(await a.getAttribute('class') ?? '').includes('bientot'), m + ' bientôt');
    }
  });
  await test('Rubriques : pack Cameroun verrouillé, formule testée sur un employé', async () => {
    await menu('Rubriques'); await page.waitForSelector('table.rubs tbody tr');
    ok(await page.locator('table.rubs tbody tr').count() >= 19, 'au moins 19 rubriques');
    await page.click('table.rubs tr:has(.code:text-is("3200"))'); await page.waitForSelector('text=formule non modifiable');
    ok(await page.locator('input.formule').getAttribute('readonly') !== null, 'IRPP en lecture seule');
    await page.click('table.rubs tr:has(.code:text-is("1010"))');
    await page.waitForFunction(() => /\d/.test(document.querySelector('.rub-detail .sum b')?.textContent ?? ''));
    ok((await page.locator('.rub-detail .sum').innerText()).includes('Test sur'), 'test sur employé');
  });
  await test('Rubriques : création, code unique refusé en double, suppression', async () => {
    const code = 'E' + String(k).padStart(3, '0');
    for (let i = 0; i < 2; i++) {
      await page.click('button:has-text("Nouvelle rubrique")'); await page.waitForSelector('.modale');
      await page.locator('.modale input').first().fill(code);
      await page.locator('.modale .field:has(label:text-is("Libellé (FR)")) input').fill('Prime test e2e');
      await page.locator('.modale select').nth(1).selectOption('formule');
      await page.locator('.modale input.formule').fill('ARRONDI(SALAIRE_BASE * 0.01)');
      await page.click('.modale button.btn');
      if (i === 0) { await page.waitForSelector('.modale', { state: 'detached' }); await page.waitForSelector(`table.rubs .code:text-is("${code}")`); }
      else { await page.waitForSelector('.modale >> text=existe déjà'); await page.click('.modale button:has-text("Annuler")'); }
    }
    await page.click(`table.rubs tr:has(.code:text-is("${code}"))`); await page.click('.rub-detail button:has-text("Supprimer")');
    await page.click('.modale button:has-text("Supprimer")'); await page.waitForSelector(`table.rubs .code:text-is("${code}")`, { state: 'detached' });
  });
  await test('Simulation : brut vers net, valeur cible net vers brut et comparaison', async () => {
    await menu('Simulation'); await page.waitForSelector('.res .r.big');
    const net1 = await page.locator('.res .r.big b').innerText(); ok(/\d/.test(net1), 'net');
    await page.click('button:has-text("Comparer un 2e scénario")');
    await page.click('.seg button:has-text("Valeur cible")');
    await page.locator('.content .grille-form input[type=number]').first().fill('400000');
    await page.waitForSelector('.res >> text=Salaire de base nécessaire');
    await page.waitForFunction(() => Number((document.querySelector('.res .r.big b')?.textContent ?? '').replace(/\D/g, '')) >= 400000);
    ok(await page.locator('text=Comparaison des scénarios').count() === 1, 'comparaison');
    await page.click('details.detail-sim summary'); ok(await page.locator('details.detail-sim .code:text-is("3200")').count() === 1, 'détail IRPP');
  });
  await test('Paie : recalcul du mois en cours et indicateurs', async () => {
    await menu('Paie et bulletins'); await page.waitForSelector('.kpi');
    await page.click('button:has-text("Recalculer"), button:has-text("Calculer la paie")'); await page.waitForSelector('text=/bulletins? calculés?/');
    ok(await page.locator('.content table tbody tr').count() > 5, 'bulletins listés');
  });
  await test('Paie : variable du mois ajoutée puis supprimée', async () => {
    await page.click('.tabs button:has-text("Variables du mois")'); await page.waitForSelector('form.ajout-var');
    await page.locator('form.ajout-var select').nth(1).selectOption({ label: '1400 · Prime de rendement' });
    await page.locator('form.ajout-var input[type=number]').last().fill('12345');
    await page.locator('form.ajout-var input:not([type=number])').last().fill('(test e2e)');
    await page.click('form.ajout-var button.btn'); await page.waitForSelector('td:text-is("(test e2e)")');
    await page.click('tr:has(td:text-is("(test e2e)")) button.danger'); await page.waitForSelector('td:text-is("(test e2e)")', { state: 'detached' });
    ok(await page.locator('text=Avance sur allocation de congé').count() >= 1, 'bloc avance de congé');
  });
  await test('Paie : éléments fixes et paramètres du pack', async () => {
    await page.click('.tabs button:has-text("Éléments fixes")'); await page.waitForSelector('table.elements tbody tr input');
    await page.click('.tabs button:has-text("Paramètres")'); await page.waitForSelector('text=Pack de paie 2026.1');
    ok(await page.locator('select >> nth=1').count() === 1, 'sélecteurs');
  });
  await test('Bulletin : détail conforme (brut, retenues, net) et PDF', async () => {
    await page.click('.tabs button:has-text("Bulletins")'); await page.click('.content table tbody tr >> nth=0'); await page.waitForSelector('.slip');
    const txt = await page.locator('.slip').innerText();
    for (const m of ['BULLETIN DE PAIE', 'Salaire brut', 'CNPS pension vieillesse', 'IRPP', 'Total des retenues', 'Net à payer']) ok(txt.includes(m), m);
    await page.locator('.content select').first().selectOption('detaille'); await page.waitForSelector('.slip th:text-is("Patronal")');
    const p = pdfOuvert(); await page.click('button:has-text("PDF")'); ok(await p, 'PDF'); await fermerOnglets();
  });
  await test('Langue : bulletin en anglais puis en espagnol', async () => {
    await page.locator('select.choix-langue').selectOption('en'); await page.waitForSelector('.slip >> text=PAYSLIP');
    await page.locator('select.choix-langue').selectOption('es'); await page.waitForSelector('.slip >> text=Neto a pagar');
    await page.locator('select.choix-langue').selectOption('fr');
  });

  await connexion('RH');
  await test('RH : simulation accessible, rubriques et paie masquées', async () => {
    ok(await page.locator('nav.side a:has(.lbl:text-is("Simulation"))').count() === 1, 'simulation');
    for (const m of ['Rubriques', 'Paie et bulletins']) ok(await page.locator(`nav.side a:has(.lbl:text-is("${m}"))`).count() === 0, m);
    await menu('Simulation'); await page.waitForSelector('.res .r.big');
  });

  await connexion('Employé');
  await test('Employé : dernier bulletin clôturé dans Mon espace, détail et PDF', async () => {
    ok(await page.locator('nav.side a:has(.lbl:text-is("Paie et bulletins"))').count() === 0, 'pas de menu paie');
    await menu('Mon espace'); await page.waitForSelector('.kpi >> text=Télécharger le PDF');
    const p = pdfOuvert(); await page.click('.kpi button:has-text("Télécharger le PDF")'); ok(await p, 'PDF'); await fermerOnglets();
    await page.click('.qa:has-text("Mon bulletin de paie")'); await page.waitForSelector('.slip');
    ok(await page.locator('text=Bulletin provisoire').count() === 0, 'pas provisoire');
  });
  await test('Aucune erreur JavaScript', async () => { ok(erreursJs.length === 0, erreursJs.join(' | ')); });

  const n = res.filter(Boolean).length; console.log(`\n${n}/${res.length} scénarios réussis`);
  await b.close(); process.exit(n === res.length ? 0 : 1);
})();
