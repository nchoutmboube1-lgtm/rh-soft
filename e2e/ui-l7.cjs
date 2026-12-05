// Scénarios navigateur de la livraison 7 : congés, feuilles de temps, validations, présence, circuits, espaces, notifications. Entreprise « littoral » semée (seed-douala + seed-l7).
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
  catch (e) { res.push(false); await page.screenshot({ path: `shots/l7-echec-${++nEchec}.png` }).catch(() => {}); console.log('  ✗ ' + nom + ' — ' + e.message.split('\n')[0]); }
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


const iso = (d) => d.toISOString().slice(0, 10);
const plus = (n) => { const d = new Date(); d.setUTCHours(12); d.setUTCDate(d.getUTCDate() + n); return d; };
const k = Math.floor(Date.now() / 60000) % 400;
// Un mardi lointain, différent à chaque exécution (évite les chevauchements entre deux passages).
const mardi = (() => { const d = plus(60 + k * 7); while (d.getUTCDay() !== 2) d.setUTCDate(d.getUTCDate() + 1); return iso(d); })();
// Une semaine passée, différente à chaque exécution (aucun congé de test n'y tombe).
const jourFr = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' }).format(new Date(mardi + 'T12:00:00Z'));
const lundiLoin = (() => { const d = plus(-14 - (k % 300) * 7); while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() - 1); return iso(d); })();

(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1360, height: 900 }, acceptDownloads: true });
  page = await ctx.newPage();
  const erreursJs = []; page.on('pageerror', (e) => erreursJs.push(e.message));

  await connexion('Employé');
  await test('Employé : menu Mon espace, Congés, Feuilles de temps ; pas Mon équipe ni Présence ni Circuits', async () => {
    for (const m of ['Mon espace', 'Notifications', 'Congés et absences', 'Feuilles de temps']) ok(await page.locator(`nav.side a:has(.lbl:text-is("${m}"))`).count() === 1, m);
    for (const m of ['Mon équipe', 'Présence et planning', 'Circuits de validation']) ok(await page.locator(`nav.side a:has(.lbl:text-is("${m}"))`).count() === 0, m);
  });
  await test('Employé : demande de permission avec décompte, circuit et envoi', async () => {
    await menu('Congés et absences'); await page.waitForSelector('.flow');
    await page.locator('.content form select').first().selectOption('permission');
    await page.locator('.content form input[type=date]').first().fill(mardi);
    await page.locator('.content form input[type=date]').nth(1).fill(mardi);
    await page.locator('.content form textarea').fill('Rendez-vous administratif (test e2e)');
    await page.waitForFunction(() => document.querySelector('.sum')?.textContent?.includes('1 j'));
    ok((await page.locator('.flow').innerText()).includes('NJOYA'), 'manager dans le circuit');
    await page.click('.content form button.btn'); await page.waitForSelector('text=Demande envoyée');
    await page.waitForSelector('tbody tr:has-text("Rendez-vous administratif (test e2e)") >> text=En attente');
  });
  await test('Employé : feuille de temps saisie puis soumise', async () => {
    await page.goto(BASE + '/feuilles-de-temps?semaine=' + lundiLoin); await page.waitForSelector('table.ts');
    // Une semaine avec un jour férié n'a que la ligne pré-remplie : on ajoute alors une activité.
    if (!(await page.locator('table.ts input.act').count())) await page.click('button:has-text("Ajouter une activité")');
    await page.locator('table.ts input.act').first().fill('Livraisons Kribi');
    const h = page.locator('table.ts tbody tr:has(input.act)').first().locator('input.h');
    for (let i = 0; i < 5; i++) await h.nth(i).fill(i === 4 ? '10' : '8');
    ok(/4[2-9] h|5\d h/.test(await page.locator('table.ts tr.tot').innerText()), 'total');
    ok((await page.locator('.kpi').nth(1).innerText()).includes('2 h'), '2 h sup.');
    await page.click('button:has-text("Soumettre au manager")');
    await page.waitForSelector('.kpi >> text=Soumise');
    ok(await page.locator('table.ts input.h:not([disabled])').count() === 0, 'feuille verrouillée');
  });
  await test('Employé : Mon espace et attestation de travail en PDF', async () => {
    await menu('Mon espace'); await page.waitForSelector('text=Bonjour');
    // Chromium sans interface télécharge le PDF au lieu de l'afficher : on écoute l'onglet dès sa création.
    const r = await new Promise((fin) => {
      const t = setTimeout(() => fin(null), 12000);
      page.context().once('page', (pg) => {
        pg.on('download', () => { clearTimeout(t); fin('download'); });
        pg.on('framenavigated', (f) => { if (f.url().startsWith('blob:')) { clearTimeout(t); fin('blob'); } });
      });
      page.click('.qa:has-text("Attestation de travail")');
    });
    ok(r, 'ni affichage ni téléchargement');
    for (const pg of page.context().pages()) if (pg !== page) await pg.close().catch(() => {});
  });

  await connexion('Manager');
  await test('Manager : la demande arrive dans « Mon équipe », il la valide', async () => {
    await menu('Mon équipe'); await page.waitForSelector('text=Membres de l\'équipe');
    const li = page.locator(`.li:has-text("Joël ONANA · congé"):has-text("${jourFr} → ${jourFr}")`).first();
    await li.waitFor(); await li.locator('button:has-text("Valider")').click();
    await page.locator(`.li:has-text("Joël ONANA · congé"):has-text("${jourFr} → ${jourFr}")`).first().waitFor({ state: 'detached', timeout: 15000 });
  });
  await test('Manager : refuse la feuille de temps avec un motif', async () => {
    const li = page.locator('.li:has-text("Joël ONANA · heures supplémentaires")').first(); await li.waitFor();
    await li.locator('button:has-text("Refuser")').click(); await page.waitForSelector('dialog[open]');
    await page.fill('dialog[open] textarea', 'Merci de détailler les 2 h de vendredi.');
    await page.click('dialog[open] button.btn'); await page.waitForSelector('dialog[open]', { state: 'detached' });
  });

  await connexion('Administrateur');
  await test('RH : deuxième étape du circuit, validation finale', async () => {
    await menu('Mon équipe');
    const li = page.locator(`.li:has-text("Joël ONANA · congé"):has-text("${jourFr} → ${jourFr}")`).first(); await li.waitFor();
    ok((await li.innerText()).includes('étape 2 sur 2'), 'étape 2');
    await li.locator('button:has-text("Valider")').click(); await page.waitForTimeout(800);
  });
  await test('RH : historique des circuits et modification d\'un délai', async () => {
    await menu('Circuits de validation'); await page.waitForSelector('.wf');
    ok((await page.locator('table').innerText()).includes('Joël ONANA'), 'historique');
    await page.click('.wl:has-text("Heures supplémentaires")'); await page.click('h3 button:has-text("Modifier")');
    const delai = page.locator('.wst .bx').first().locator('input[type=number]').last();
    const avant = await delai.inputValue();
    await delai.fill('36'); await page.click('.modale-pied button.btn');
    await page.waitForSelector('.tags >> text=Délai 36 h, puis relance');
    await page.click('h3 button:has-text("Modifier")'); await page.locator('.wst .bx').first().locator('input[type=number]').last().fill(avant || '48'); await page.click('.modale-pied button.btn');
    await page.waitForSelector('.tags >> text=Délai ' + (avant || '48') + ' h, puis relance');
  });
  await test('RH : planning, affectation d\'une formation', async () => {
    await page.goto(BASE + '/presence?semaine=' + lundiLoin); await page.waitForSelector('table.pl');
    const ligne = page.locator('table.pl tbody tr:has-text("Joël ONANA")');
    await ligne.locator('button.case').nth(2).click(); await page.waitForSelector('dialog[open]');
    await page.locator('dialog[open] select').nth(1).selectOption('formation');
    await page.click('dialog[open] button.btn'); await page.waitForSelector('dialog[open]', { state: 'detached' });
    await ligne.locator('td').nth(3).locator('text=Formation').waitFor();
    ok((await page.locator('table').last().innerText()).includes('Congés acquis'), 'compteurs');
  });
  await test('RH : fiche employé, onglets Congés et Feuilles de temps', async () => {
    await ouvrirFiche('ONANA');
    await page.click('role=tab[name="Congés"]'); await page.waitForSelector('.kpi >> text=Solde');
    ok((await page.locator('table').innerText()).includes('Rendez-vous administratif (test e2e)'), 'congé listé');
    await page.click('role=tab[name="Feuilles de temps"]'); await page.waitForSelector('table >> text=Refusée');
  });

  await connexion('Employé');
  await test('Employé : notifications (validée, refusée), cloche et tout marquer comme lu', async () => {
    ok(Number(await page.locator('.cloche b').innerText()) >= 2, 'cloche');
    await page.click('.cloche'); await page.waitForSelector('.nt');
    const txt = await page.locator('.card').first().innerText();
    ok(txt.includes('Ta demande est validée') && txt.includes('Ta demande est refusée'), 'messages');
    ok(txt.includes('Merci de détailler'), 'motif');
    await page.click('button:has-text("Tout marquer comme lu")'); await page.waitForFunction(() => !document.querySelector('.cloche b'));
  });
  await test('Employé : la feuille refusée redevient modifiable', async () => {
    await page.goto(BASE + '/feuilles-de-temps?semaine=' + lundiLoin); await page.waitForSelector('.kpi >> text=Refusée');
    ok(await page.locator('table.ts input.h:not([disabled])').count() > 0, 'modifiable');
  });
  await test('Langue : écran congés en anglais puis en espagnol', async () => {
    await menu('Congés et absences'); await page.locator('select.choix-langue').selectOption('en');
    await page.waitForSelector('h1:text("Request leave")'); ok(await page.locator('text=Approval workflow').count() === 1, 'circuit EN');
    await page.locator('select.choix-langue').selectOption('es'); await page.waitForSelector('h1:text("Solicitar vacaciones")');
    await page.locator('select.choix-langue').selectOption('fr');
  });
  await test('Aucune erreur JavaScript', async () => { ok(erreursJs.length === 0, erreursJs.join(' | ')); });

  const n = res.filter(Boolean).length; console.log(`\n${n}/${res.length} scénarios réussis`);
  await b.close(); process.exit(n === res.length ? 0 : 1);
})();
