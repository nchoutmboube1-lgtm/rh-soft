const { chromium } = require('playwright');
const fs = require('fs');

(async () => {
  const { totp, suite, eq, ok } = await import('./lib.js');
  const BASE = process.env.BASE, S = process.env.SUFFIX;
  const SA = { email: process.env.SA_EMAIL, mdp: process.env.SA_PWD };
  const secrets = JSON.parse(fs.readFileSync(process.env.SECRETS_FILE ?? './secrets.json', 'utf8'));
  const saSecret = secrets[`|${SA.email}`];
  const T = suite();
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const erreursConsole = [];
  page.on('console', (m) => { if (m.type() === 'error') erreursConsole.push(m.text()); });
  page.on('pageerror', (e) => erreursConsole.push('pageerror ' + e.message));
  let nEchec = 0; const origTest = T.test.bind(T);
  T.test = (nom, fn) => origTest(nom, async () => { try { await fn(); } catch (e) { await page.screenshot({ path: `shots/echec-${++nEchec}.png` }).catch(() => {}); console.log('    PAGE: ' + (await page.locator('body').innerText().catch(() => '')).slice(0, 350).replace(/\n/g, ' | ')); throw e; } });
  page.setDefaultTimeout(8000);
  const txt = async (sel) => (await page.locator(sel).first().innerText()).trim();

  T.groupe('12. Interface web : connexion, langues, thèmes');
  await T.test('La page de connexion s’affiche en français par défaut', async () => {
    await page.goto(BASE + '/'); await page.waitForSelector('h1');
    eq(await txt('h1'), 'Connexion');
  });
  await T.test('Bascule FR → EN → ES sur la page de connexion', async () => {
    await page.selectOption('select[aria-label]', 'en'); eq(await txt('h1'), 'Sign in');
    await page.selectOption('select[aria-label]', 'es'); eq(await txt('h1'), 'Iniciar sesión');
    await page.selectOption('select[aria-label]', 'fr'); eq(await txt('h1'), 'Connexion');
  });
  await T.test('Identifiants invalides : message d’erreur affiché', async () => {
    await page.fill('input[type=email]', 'inconnu@x.test'); await page.fill('input[type=password]', 'mauvais-mdp');
    await page.click('button.primary'); await page.waitForSelector('.erreur');
    eq(await txt('.erreur'), 'Identifiants invalides.');
  });
  await T.test('Page de connexion : œil du mot de passe et identifiant d’entreprise expliqué', async () => {
    await page.reload(); await page.waitForSelector('input[type=password]');
    await page.fill('input[type=password]', 'secret-visible'); await page.click('button.oeil');
    eq(await page.locator('.mdp input').getAttribute('type'), 'text'); await page.click('button.oeil');
    eq(await page.locator('.mdp input').getAttribute('type'), 'password');
    ok((await txt('#aide-entreprise')).includes('Laissez vide'));
  });
  await T.test('Connexion super-administrateur avec code 2FA', async () => {
    await page.reload(); await page.waitForSelector('input[type=email]');
    await page.fill('input[type=email]', SA.email); await page.fill('input[type=password]', SA.mdp); await page.click('button.primary');
    await page.waitForSelector('input[autocomplete=one-time-code]');
    eq(await txt('h1'), 'Double authentification');
    await page.fill('input[autocomplete=one-time-code]', totp(saSecret)); await page.click('button.primary');
    await page.waitForSelector('nav.side');
    await page.selectOption('.top select.choix-langue', 'fr'); // la langue choisie est mémorisée sur le compte
    ok((await txt('.side .me')).includes(SA.email));
  });
  await T.test('Le super-admin sans entreprise choisie ne voit que « Entreprises »', async () => {
    const liens = await page.locator('nav.side a:not(.me)').allInnerTexts(); eq(liens, ['Entreprises', 'Tableau de bord']);
  });
  await T.test('La liste des entreprises affiche les deux entreprises de test', async () => {
    await page.click('text=Entreprises'); await page.waitForSelector('table');
    const t = await page.locator('table').innerText(); ok(t.includes(`alpha${S}`) && t.includes(`beta${S}`), t);
  });
  await T.test('Créer une entreprise depuis l’interface', async () => {
    const uc = `ui${S}${Date.now() % 100000}`;
    await page.click('button.primary:has-text("Installer une entreprise")');
    await page.locator('.content input').nth(0).fill(`TEST E2E UI ${uc}`); await page.locator('.content input').nth(2).fill(uc);
    await page.click('button.primary:has-text("Continuer")'); await page.waitForSelector('.opt.sel:has-text("Cameroun")');
    ok(await page.locator('.opt:has-text("Sénégal")').isDisabled(), 'pays sans pack non sélectionnable');
    await page.click('.opt:has-text("English")'); await page.click('button.primary:has-text("Continuer")');
    await page.click('.opt:has-text("Vif")'); await page.click('button.primary:has-text("Continuer")');
    await page.fill('.content input[type=email]', `admin@${uc}.test`); await page.fill('.content .mdp input', 'Scenario-Test-2026x');
    await page.click('button.primary:has-text("Installer l’entreprise")'); await page.waitForSelector('h3:has-text("est installée")');
    await page.click('button:has-text("Retour à la liste")');
    await page.waitForFunction((c) => document.querySelector('table')?.innerText.includes(c), uc);
    const ligne = await page.locator(`tr:has-text("${uc}")`).innerText(); ok(ligne.includes('CM') && ligne.includes('EN') && ligne.includes('Vif'), ligne);
  });
  await T.test('Choisir une entreprise débloque les modules métier', async () => {
    await page.selectOption('select[aria-label="Choisir une entreprise"]', `alpha${S}`);
    await page.waitForSelector('nav.side a:has-text("Employés")');
    const liens = await page.locator('nav.side a').allInnerTexts();
    for (const l of ['Organigramme', 'Employés', 'Contrats', 'Rôles et accès', "Journal d'audit"]) ok(liens.includes(l), 'manque ' + l);
  });
  await T.test('Tableau de bord : 4 indicateurs, effectif par direction et menu complet', async () => {
    await page.click('nav.side a:has(.lbl:text-is("Tableau de bord"))'); await page.waitForSelector('.kpi b');
    eq(await page.locator('.kpi').count(), 4);
    await page.waitForSelector('.barre');
    const nav = await page.locator('nav.side a').allInnerTexts();
    ok(nav.length >= 12, 'menu complet'); // les modules livrés perdent leur mention « Bientôt » au fil des livraisons
    await page.click('nav.side a:has-text("Feuilles de temps")'); await page.waitForSelector('.card.bientot');
    ok((await txt('.head')).includes('Livraison 7'));
  });
  await T.test('Organigramme : l’arbre créé par l’API s’affiche, création d’une unité via l’interface', async () => {
    await page.click('nav.side >> text=Organigramme'); await page.waitForFunction(() => document.querySelector('.tree')?.innerText.includes('Direction générale'));
    await page.click('button.primary:has-text("Ajouter une entité")');
    const f = page.locator('form.card').first();
    await f.locator('input').nth(0).fill('DAF'); await f.locator('input').nth(1).fill('Direction financière');
    await f.locator('button.primary').click();
    await page.waitForFunction(() => document.querySelector('.tree')?.innerText.includes('Direction financière'));
  });
  await T.test('Établissements (n° CNPS) et emplois affichés', async () => {
    await page.waitForSelector('.g2 table');
    const tout = await txt('.content'); ok(tout.includes('123456789'), 'n° CNPS'); ok(tout.includes('Comptable'), 'emploi');
  });
  await T.test('Employés : liste paginée, recherche, création, fiche', async () => {
    await page.click('nav.side >> text=Employés'); await page.waitForSelector('table tbody tr');
    ok((await page.locator('.pager').innerText()).includes('/'));
    await page.fill('.filtres input', 'ALICE'); await page.waitForFunction(() => document.querySelectorAll('tbody tr').length === 2);
    await page.click('button.primary:has-text("Nouvel employé")');
    const f = page.locator('dialog[open] form');
    await f.locator('input').nth(0).fill('NDONGO'); await f.locator('input').nth(1).fill('Marie'); await f.locator('button.primary').click();
    await page.waitForSelector('h1:has-text("Marie NDONGO")');
  });
  await T.test('Fiche : bouton Modifier, enregistrement et parcours (mutation)', async () => {
    await page.click('.fiche-entete button:has-text("Modifier")'); await page.waitForSelector('dialog[open]');
    await page.locator('dialog[open] input[type=tel]').fill('+237 699 00 11 22');
    await page.locator('dialog[open] select').nth(4).selectOption({ index: 1 });
    await page.click('dialog[open] button.primary'); await page.waitForSelector('dialog[open]', { state: 'detached' });
    await page.waitForFunction(() => document.querySelector('.infos')?.innerText.includes('+237 699 00 11 22'));
  });
  await T.test('Fiche : contrat CDI créé, activé, avenant de salaire', async () => {
    await page.click('role=tab[name="Contrats"]'); await page.click('button:has-text("Nouveau contrat")'); await page.waitForSelector('dialog[open]');
    await page.locator('dialog[open] input[type=number]').nth(1).fill('250000'); await page.click('dialog[open] button.primary');
    await page.waitForSelector('tbody tr:has-text("Actif")');
    await page.click('tbody a:has-text("Ouvrir")'); await page.waitForSelector('h1:has-text("Contrat de travail")');
    await page.click('button:has-text("Nouvel avenant")'); await page.waitForSelector('dialog[open]');
    await page.locator('dialog[open] input').nth(0).fill('Augmentation'); await page.locator('dialog[open] input[type=number]').nth(0).fill('275000');
    await page.click('dialog[open] button.primary'); await page.waitForSelector('dialog[open]', { state: 'detached' });
    await page.waitForFunction(() => /275/.test(document.querySelector('td.changement')?.innerText ?? ''));
    await page.goBack(); await page.waitForSelector('.fiche-entete');
  });
  await T.test('Parcours de l’employé affiche l’embauche', async () => {
    await page.click('role=tab[name="Parcours"]'); await page.waitForSelector('tbody tr'); ok((await txt('tbody')).includes('Embauche'));
  });
  await T.test('Alertes contrats : écran accessible', async () => {
    await page.click('nav.side a:has-text("Contrats")'); await page.waitForSelector('table'); eq(await txt('h1'), 'Contrats');
    await page.click('role=tab[name=/Échéances/]'); await page.waitForSelector('table');
  });
  await T.test('Rôles et accès : 6 rôles livrés et création d’un utilisateur', async () => {
    await page.click('nav.side >> text=Rôles et accès'); await page.waitForSelector('.card h2');
    const noms = await page.locator('.card h2').allInnerTexts(); ok(noms.length >= 6, noms.join('|'));
    await page.click('role=tab[name="Utilisateurs"]');
    const f = page.locator('form.card').first();
    await f.locator('input[type=email]').fill(`ui-rh@alpha${S}.test`); await f.locator('input[type=password]').fill('Scenario-Test-2026x');
    await f.locator('select').selectOption({ label: 'Responsable RH' }); await f.locator('button.primary').click();
    await page.waitForFunction((e) => document.querySelector('table')?.innerText.includes(e), `ui-rh@alpha${S}.test`);
  });
  await T.test('Journal d’audit : lignes visibles et filtre par action', async () => {
    await page.click("nav.side >> text=Journal d'audit"); await page.waitForSelector('tbody tr');
    await page.selectOption('select >> nth=3', 'creation').catch(async () => { await page.locator('select').filter({ hasText: 'creation' }).selectOption('creation'); });
    await page.waitForTimeout(500); const lignes = await page.locator('tbody tr td:nth-child(2)').allInnerTexts(); ok(lignes.length > 0 && lignes.every((l) => l === 'creation'), lignes.slice(0, 5).join(','));
  });
  await T.test('Langues : navigation en anglais puis espagnol, persistante après rechargement', async () => {
    await page.selectOption('.top select[aria-label="Langue"]', 'en');
    const nav = await page.locator('nav.side a:not(.me) .lbl').allInnerTexts(); for (const l of ['Dashboard', 'Companies', 'Org chart', 'Employees', 'Contracts', 'Roles and access', 'Audit log']) ok(nav.includes(l), 'manque ' + l);
    await page.selectOption('.top select[aria-label="Language"]', 'es');
    ok((await page.locator('nav.side a .lbl').allInnerTexts()).includes('Empleados'));
    await page.reload(); await page.waitForSelector('nav.side'); ok((await page.locator('nav.side a .lbl').allInnerTexts()).includes('Empleados'));
    await page.click('nav.side >> text=Empleados'); await page.waitForSelector('table'); eq(await txt('h1'), 'Empleados');
    await page.selectOption('.top select.choix-langue', 'fr');
  });
  await T.test('Thèmes Corporate, Clair, Vif × clair/sombre : variables CSS appliquées', async () => {
    const lire = () => page.evaluate(() => ({ theme: document.documentElement.dataset.theme, mode: document.documentElement.dataset.mode, primary: getComputedStyle(document.documentElement).getPropertyValue('--c-primary').trim(), bg: getComputedStyle(document.body).backgroundColor }));
    const vus = new Set();
    await page.goto(BASE + '/profil'); await page.waitForSelector('h1:has-text("Mon profil")');
    const sel = (i) => page.locator('.content select').nth(i);
    for (const th of ['corporate', 'clair', 'vif']) for (const mode of ['light', 'dark']) {
      await sel(2).selectOption(th); await sel(1).selectOption(mode);
      const v = await lire(); eq([v.theme, v.mode], [th, mode]); vus.add(v.primary + '|' + v.bg);
      await page.screenshot({ path: `shots/theme-${th}-${mode}.png` });
    }
    eq(vus.size, 6, 'les 6 combinaisons doivent avoir un rendu distinct');
    await sel(2).selectOption('corporate'); await sel(1).selectOption('light');
  });
  await T.test('Thème conservé après rechargement', async () => {
    await page.locator('.content select').nth(2).selectOption('vif'); await page.reload(); await page.waitForSelector('nav.side');
    eq(await page.evaluate(() => document.documentElement.dataset.theme), 'vif'); await page.locator('.content select').nth(2).selectOption('');
  });
  await T.test('Mobile 375 px : pas de défilement horizontal sur les écrans principaux', async () => {
    await page.setViewportSize({ width: 375, height: 800 });
    for (const lien of ['Organigramme', 'Employés', 'Rôles et accès', "Journal d'audit", 'Contrats']) {
      await page.click(`nav.side a:has(.lbl:text-is("${lien}"))`); await page.waitForTimeout(400);
      const d = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); ok(d <= 1, `${lien}: débordement ${d}px`);
    }
    await page.screenshot({ path: 'shots/mobile-audit.png' });
    await page.setViewportSize({ width: 1280, height: 800 });
  });
  await T.test('Déconnexion : retour à la connexion, jeton supprimé', async () => {
    await page.click('.profil-btn'); await page.click('role=menuitem[name=/Déconnexion/]'); await page.waitForSelector('input[type=email]');
    eq(await page.evaluate(() => sessionStorage.getItem('jeton')), null);
  });
  await T.test('Session expirée (jeton invalide) : retour à la connexion', async () => {
    await page.evaluate(() => sessionStorage.setItem('jeton', '1|faux')); await page.reload(); await page.waitForSelector('input[type=email]');
  });
  await T.test('Aucune erreur JavaScript en console pendant le parcours', async () => {
    const utiles = erreursConsole.filter((e) => !/401|status of 4\d\d/.test(e)); ok(utiles.length === 0, utiles.slice(0, 3).join(' | '));
  });
  await browser.close();
  const res = T.resultats();
  fs.writeFileSync(process.env.OUT ?? 'resultats-ui.json', JSON.stringify({ base: BASE, date: new Date().toISOString(), resultats: res }, null, 1));
  console.log(`\n${res.filter((r) => r.ok).length}/${res.length} scénarios réussis`);
  process.exit(res.every((r) => r.ok) ? 0 : 1);
})();
