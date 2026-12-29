/* =========================================================
   SUITE PLAYWRIGHT E2E AUDIT TOLÉRANCE ZÉRO (100 % LOCAL ISOLÉ)
   - Sentinelle globale : échoue immédiatement sur pageerror, console.error ou HTTP >= 400 inattendu
   - Exécutée sur Desktop (1440x900) ET Mobile (375x812, tactile)
   - RÈGLE N°0 : tourne EXCLUSIVEMENT contre 127.0.0.1:4174 + sandbox D1 jetable (zéro prod)
   - Comptes de test préfixés __audit_test_
   ========================================================= */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { test, expect } = require('@playwright/test');

const I18N_SHOT_DIR = path.join(os.homedir(), '.mpq-local-runtime', 'pw-audit-results', 'i18n_shots');

const ADMIN_EMAIL = '__audit_test_admin@example.test';
const ADMIN_PASS = 'AuditAdmin-2026!#99';

function attachStrictSentinel(page, { allowHttpError = () => false, allowConsoleError = () => false } = {}) {
  const errors = [];
  page.on('pageerror', (err) => {
    errors.push(`PAGEERROR: ${err?.message || err}`);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      if (!allowConsoleError(txt, msg.location()?.url || '')) {
        errors.push(`CONSOLE.ERROR: ${txt}`);
      }
    }
  });
  page.on('response', (resp) => {
    const status = resp.status();
    if (status >= 400) {
      const url = resp.url();
      if (!allowHttpError(url, status)) {
        errors.push(`HTTP_${status}: ${url}`);
      }
    }
  });
  return {
    assertZeroErrors() {
      expect(errors, `Erreurs capturées par la sentinelle:\n${errors.join('\n')}`).toEqual([]);
    }
  };
}

async function assertCleanLayout(page, label) {
  const metrics = await page.evaluate(() => {
    const html = document.documentElement;
    const bodyTextLen = (document.body?.innerText || '').trim().length;
    const brokenImgs = Array.from(document.querySelectorAll('img'))
      .filter((img) => img.offsetParent !== null)
      .filter((img) => !img.complete || img.naturalWidth === 0)
      .map((img) => img.getAttribute('src') || '(no-src)');
    return {
      bodyTextLen,
      scrollWidth: html.scrollWidth,
      innerWidth: window.innerWidth,
      brokenImgs
    };
  });
  expect(metrics.bodyTextLen, `[${label}] rendu vide`).toBeGreaterThan(20);
  expect(
    metrics.scrollWidth,
    `[${label}] débordement horizontal (${metrics.scrollWidth} > ${metrics.innerWidth})`
  ).toBeLessThanOrEqual(metrics.innerWidth + 1);
  expect(metrics.brokenImgs, `[${label}] images cassées`).toEqual([]);
}

async function premarkTourAndEnableAllModules(page) {
  await page.addInitScript(() => {
    try {
      localStorage.setItem('mpq_tour_seen_v1', '1');
      localStorage.setItem(
        'mpq_enabled_modules',
        JSON.stringify({
          breviary: true,
          bible: true,
          laPriere: true,
          imitation: true,
          summa: true,
          catechism: true,
          chants: true
        })
      );
    } catch { /* ignoré */ }
  });
}

test.describe('Phase 5 — Audit E2E complet (Tolérance Zéro)', () => {
  test('1. Crawl 100 % routes statiques, 404 propre, blocage fichiers internes & F5', async ({ page, request }) => {
    let testingIntentional404 = false;
    const sentinel = attachStrictSentinel(page, {
      allowHttpError: (url, status) => testingIntentional404 && url.includes('route-inexistante-audit-404') && status === 404,
      allowConsoleError: (txt) => testingIntentional404 && /Failed to load resource:.*404/i.test(txt)
    });

    await premarkTourAndEnableAllModules(page);

    for (const route of ['/', '/privacy.html', '/terms.html', '/admin/']) {
      const resp = await page.goto(route, { waitUntil: 'domcontentloaded' });
      expect(resp?.status(), `Route ${route} statut HTTP`).toBe(200);
      await page.waitForTimeout(300);
      await assertCleanLayout(page, route);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(250);
      await assertCleanLayout(page, `${route} (après F5)`);
    }
    // 0 erreur console/page/HTTP sur 100 % des vraies routes avant le test 404 volontaire
    sentinel.assertZeroErrors();

    // 404 propre sur route inexistante
    testingIntentional404 = true;
    const r404 = await page.goto('/route-inexistante-audit-404', { waitUntil: 'domcontentloaded' });
    expect(r404?.status()).toBe(404);
    await expect(page.locator('body')).toContainText(/introuvable|404|retour/i);
    await assertCleanLayout(page, '/route-inexistante-audit-404');
    testingIntentional404 = false;

    // Sécurité : fichiers internes & sensibles strictement inaccessibles
    for (const blocked of ['/worker/wrangler.toml', '/backups/', '/AGENTS.md', '/RECOVERY_GUIDE.md', '/.env', '/package.json']) {
      const res = await request.get(blocked);
      expect(res.status(), `Le chemin protégé ${blocked} doit renvoyer 404`).toBe(404);
    }

    sentinel.assertZeroErrors();
  });

  test('2. Accueil, Onboarding Missel, Modales (Échap & backdrop), i18n FR/EN/ES & persistance F5', async ({ page }) => {
    const sentinel = attachStrictSentinel(page);

    // Première visite : la visite guidée propose le choix Temps ordinaire / Missel de 1962
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const tourOverlay = page.locator('.tour-overlay');
    await expect(tourOverlay).toBeVisible({ timeout: 5000 });
    await expect(tourOverlay).toContainText(/Temps ordinaire|Missel/i);

    // Choisir Temps ordinaire puis fermer la visite guidée
    const ordBtn = tourOverlay.locator('button', { hasText: /Temps ordinaire/i }).first();
    if (await ordBtn.isVisible()) await ordBtn.click();
    const skipBtn = tourOverlay.locator('.tour-skip-btn').first();
    await skipBtn.click();
    await expect(tourOverlay).toHaveCount(0);

    // Vérifier l'accueil propre : date du jour présente, aucune mention Synchro cloud sur l'accueil
    await expect(page.locator('#header-today-date')).toBeVisible();
    await expect(page.locator('#view-list')).not.toContainText(/Synchro cloud\s*:/i);
    await assertCleanLayout(page, 'Accueil');

    // Ouvrir Paramètres -> fermeture par Échap
    await page.locator('#btn-open-info').click();
    await expect(page.locator('#sheet-info')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#sheet-info')).toHaveClass(/hidden/);

    // Ouvrir Paramètres -> changer Thème Sombre + Langue EN -> ES -> FR + vérifier persistance F5
    await page.locator('#btn-open-info').click();
    await expect(page.locator('#sheet-info')).toBeVisible();

    // Sous-page Affichage & Lecture -> Mode sombre
    await page.locator('#sheet-info [data-open-settings-page="appearance"]').click();
    await page.locator('#settings-theme-switch [data-theme-choice="dark"]').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    // Retour racine Paramètres -> Sous-page Langue -> Anglais -> Espagnol -> Anglais
    await page.locator('#btn-settings-sub-back').click();
    await page.locator('#sheet-info [data-open-settings-page="language"]').click();
    await page.locator('#settings-lang-list [data-lang-choice="es"]').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await page.locator('#settings-lang-list [data-lang-choice="en"]').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');

    // Recharger F5 : thème sombre + langue EN doivent persister
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');

    // Revenir en Français + Mode clair via Paramètres + fermer par clic backdrop
    await page.locator('#btn-open-info').click();
    await page.locator('#sheet-info [data-open-settings-page="language"]').click();
    await page.locator('#settings-lang-list [data-lang-choice="fr"]').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    await page.locator('#btn-settings-sub-back').click();
    await page.locator('#sheet-info [data-open-settings-page="appearance"]').click();
    await page.locator('#settings-theme-switch [data-theme-choice="light"]').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.locator('#modal-backdrop').click({ position: { x: 5, y: 5 } });
    await expect(page.locator('#sheet-info')).toHaveClass(/hidden/);

    sentinel.assertZeroErrors();
  });

  test('3. CRUD Prière/Neuvaine/Intention, anti-double-clic, PDF & partage #share= (session vierge sans boucle)', async ({ page, browser }) => {
    const sentinel = attachStrictSentinel(page);
    await premarkTourAndEnableAllModules(page);
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(300);

    // A. Créer une prière texte dans le Carnet (bouton + dans Mes prières 2C)
    await page.locator('#bottom-nav-capsule [data-nav-tab="carnet"]').click();
    await page.locator('#btn-add-menu').click();
    await expect(page.locator('#sheet-add')).toBeVisible();
    await page.locator('#act-new-text-prayer').click();
    await expect(page.locator('#view-prayer')).toBeVisible();

    const uniqueTitle = `Prière Audit E2E ${Date.now()}`;
    await page.locator('#edit-prayer-title').fill(uniqueTitle);
    await page.locator('#edit-prayer-content').fill('Seigneur, donnez-nous la paix et la fidélité.');
    await page.locator('#btn-prayer-edit-toggle').click();
    await expect(page.locator('#prayer-cover-title')).toHaveText(uniqueTitle);

    // B. Export PDF + lien de partage #share=
    await page.locator('#btn-prayer-share').click();
    await expect(page.locator('#sheet-share-prayer')).toBeVisible();

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#share-prayer-sheet-body button', { hasText: /Télécharger en PDF/i }).click()
    ]);
    const pdfFile = await download.path();
    expect(pdfFile, 'Téléchargement PDF attendu').toBeTruthy();
    const pdfHead = fs.readFileSync(pdfFile).subarray(0, 5).toString('ascii');
    expect(pdfHead).toBe('%PDF-');

    // Générer le lien #share= et vérifier son ouverture dans un contexte TOTALEMENT VIERGE
    await page.locator('#share-prayer-sheet-body button', { hasText: /Copier le lien/i }).click();
    const shareInput = page.locator('#share-prayer-sheet-body input[readonly]');
    await expect(shareInput).toBeVisible();
    const shareUrl = await shareInput.inputValue();
    expect(shareUrl).toContain('#share=');

    const guestCtx = await browser.newContext({ viewport: page.viewportSize() });
    const guestPage = await guestCtx.newPage();
    const guestSentinel = attachStrictSentinel(guestPage);
    await guestPage.goto(shareUrl, { waitUntil: 'domcontentloaded' });
    await expect(guestPage.locator('#sheet-shared-reader')).toBeVisible();
    await expect(guestPage.locator('#shared-reader-sheet-body')).toContainText('donnez-nous la paix');
    // Fermer la fenêtre de lecture partagée : NE DOIT PAS reboucler !
    await guestPage.keyboard.press('Escape');
    await expect(guestPage.locator('#sheet-shared-reader')).toHaveClass(/hidden/);
    await guestPage.waitForTimeout(350);
    await expect(guestPage.locator('#sheet-shared-reader')).toHaveClass(/hidden/);
    expect(guestPage.url()).not.toContain('#share=');
    guestSentinel.assertZeroErrors();
    await guestCtx.close();

    // Fermer la feuille de partage côté principal et vérifier persistance F5 (rechargement sur la prière + liste Carnet)
    await page.keyboard.press('Escape');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('#view-prayer')).toBeVisible();
    await expect(page.locator('#prayer-cover-title')).toHaveText(uniqueTitle);
    await page.locator('#btn-prayer-back').click();
    await page.locator('#bottom-nav-capsule [data-nav-tab="carnet"]').click();
    await page.locator('#mp-bento-area [data-mp-open="carnet"]').click();
    await expect(page.locator('#prayers-list')).toContainText(uniqueTitle);

    // C. Créer une Neuvaine + valider Jour 1 + vérifier persistance F5 (rechargement sur la neuvaine + liste Neuvaines)
    await page.locator('#btn-add-menu').click();
    await page.locator('#act-new-novena').click();
    await expect(page.locator('#sheet-novena')).toBeVisible();
    await page.locator('#novena-title-input').fill('Neuvaine Audit E2E');
    await page.locator('#novena-intention-input').fill('Intention de neuvaine audit');
    await page.locator('#btn-save-novena').click();
    await expect(page.locator('#view-novena')).toBeVisible();
    await expect(page.locator('#novena-detail-title')).toHaveText('Neuvaine Audit E2E');
    await page.locator('#novena-days-grid .day-cell').first().click();
    await expect(page.locator('#novena-detail-counter')).toContainText('1 / 9');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('#view-novena')).toBeVisible();
    await expect(page.locator('#novena-detail-counter')).toContainText('1 / 9');
    await page.locator('#btn-novena-back').click();
    await page.locator('#bottom-nav-capsule [data-nav-tab="carnet"]').click();
    await page.locator('#mp-bento-area [data-mp-open="novenas"]').click();
    await expect(page.locator('#novenas-list')).toContainText('Neuvaine Audit E2E');

    // D. Intentions : 0 checkbox, soumission vide bloquée, double-clic rapide protégé + F5
    await page.locator('#btn-add-menu').click();
    await page.locator('#act-new-intention').click();
    await expect(page.locator('#view-intentions')).toBeVisible();
    expect(await page.locator('#view-intentions input[type="checkbox"]').count()).toBe(0);

    // Soumission vide -> ne doit rien ajouter
    await page.locator('#intention-add-form button[type="submit"]').click();
    expect(await page.locator('#intentions-list .intention-item').count()).toBe(0);

    // Soumission valide avec double-clic rapide -> exactement 1 intention créée
    await page.locator('#intention-quick-input').fill('Intention fidélité E2E');
    await page.locator('#intention-add-form button[type="submit"]').dblclick();
    await expect(page.locator('#intentions-list .intention-item')).toHaveCount(1);
    await expect(page.locator('#intentions-list')).toContainText('Intention fidélité E2E');

    await assertCleanLayout(page, 'Intentions');
    sentinel.assertZeroErrors();
  });

  test('4. Authentification multi-compte, accès refusé 401 sans session & étanchéité absolue', async ({ page, request }, testInfo) => {
    let expectingUnverified403 = false;
    const sentinel = attachStrictSentinel(page, {
      allowHttpError: (url, status) => expectingUnverified403 && url.includes('/api/sync') && status === 403,
      allowConsoleError: (txt) => expectingUnverified403 && /Failed to load resource:.*403/i.test(txt)
    });
    await premarkTourAndEnableAllModules(page);

    // Sans session, /api/sync et /api/admin/me doivent impérativement renvoyer 401
    expect((await request.get('/api/sync')).status()).toBe(401);
    expect((await request.get('/api/admin/me')).status()).toBe(401);

    const suffix = `${testInfo.project.name}_${Date.now()}`;
    const u1Email = `__audit_test_${suffix}_u1@example.test`;
    const u2Email = `__audit_test_${suffix}_u2@example.test`;
    const pass = 'AuditE2E-Secret-2026!#';

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(300);

    // Inscription Compte 1 (via Paramètres 4B -> Mon compte)
    await page.locator('#btn-open-info').click();
    await page.locator('#ios-settings-account-row').click();
    await expect(page.locator('#sheet-account')).toBeVisible();
    await page.locator('#sheet-account [data-account-tab="register"]').click();
    await page.locator('#acc-email-input').fill(u1Email);
    await page.locator('#acc-password-input').fill(pass);
    await page.locator('#btn-account-submit').click();
    await expect(page.locator('#btn-account-sync-now')).toBeVisible();

    // F-01 / B03 : Aucun refreshToken ni accessToken ne doit exister dans localStorage / sessionStorage !
    const leakedTokens = await page.evaluate(() => {
      const dump = [
        ...Object.entries(localStorage),
        ...Object.entries(sessionStorage)
      ].map(([k, v]) => `${k}=${v}`).join('\n');
      return /refreshToken|accessToken|mpq_refresh_token/i.test(dump);
    });
    expect(leakedTokens, 'Zéro jeton de session toléré dans localStorage/sessionStorage').toBe(false);

    // B07 : Avant confirmation d'e-mail, la synchro doit être refusée (403 EMAIL_NOT_VERIFIED)
    expectingUnverified403 = true;
    await page.locator('#btn-account-sync-now').click();
    await expect(page.locator('#toast')).toContainText(/confirm|vérifi|verify/i);
    expectingUnverified403 = false;

    // Confirmer l'adresse e-mail avec le code local de la sandbox
    const verifyBanner = page.locator('#account-verify-banner');
    await expect(verifyBanner).toContainText(/Code de test local\s*:\s*\d{6}/i);
    const codeBanner = await verifyBanner.innerText();
    const codeMatch = codeBanner.match(/Code de test local\s*:\s*(\d{6})/i);
    expect(codeMatch, 'Code de vérification local attendu sur la sandbox').toBeTruthy();
    await page.locator('#acc-verify-code-input').fill(codeMatch[1]);
    await page.locator('#btn-acc-verify-submit').click();
    await expect(page.locator('#acc-verify-code-input')).toHaveCount(0);
    await page.keyboard.press('Escape');

    // Créer une prière secrète dans Compte 1 puis synchroniser
    await page.locator('#bottom-nav-capsule [data-nav-tab="carnet"]').click();
    await page.locator('#btn-add-menu').click();
    await page.locator('#act-new-text-prayer').click();
    const u1Prayer = `Secret U1 ${suffix}`;
    await page.locator('#edit-prayer-title').fill(u1Prayer);
    await page.locator('#edit-prayer-content').fill('Contenu strictement privé compte 1.');
    await page.locator('#btn-prayer-edit-toggle').click();
    await expect(page.locator('#prayer-cover-title')).toHaveText(u1Prayer);

    await page.locator('#btn-prayer-back').click();
    await page.locator('#bottom-nav-capsule [data-nav-tab="home"]').click();
    await page.locator('#btn-open-info').click();
    await page.locator('#ios-settings-account-row').click();
    await expect(page.locator('#btn-account-sync-now')).toBeVisible();
    await page.locator('#btn-account-sync-now').click();
    await expect(page.locator('#toast')).toContainText(/synchronisé/i);

    // Déconnexion propre Compte 1 (effacement local automatique)
    await page.locator('#btn-account-logout').click();
    await expect(page.locator('#btn-dialog-confirm')).toBeVisible();
    await page.locator('#btn-dialog-confirm').click();
    await expect(page.locator('#btn-account-submit')).toBeVisible();

    // Inscription Compte 2 sur le même appareil : ZÉRO fuite de Compte 1 !
    await page.locator('#sheet-account [data-account-tab="register"]').click();
    await page.locator('#acc-email-input').fill(u2Email);
    await page.locator('#acc-password-input').fill(pass);
    await page.locator('#btn-account-submit').click();
    await expect(page.locator('#btn-account-sync-now')).toBeVisible();
    await page.keyboard.press('Escape');

    await page.locator('#bottom-nav-capsule [data-nav-tab="carnet"]').click();
    await page.locator('#mp-bento-area [data-mp-open="carnet"]').click();
    await expect(page.locator('#prayers-list')).not.toContainText(u1Prayer);

    // Déconnexion Compte 2 puis reconnexion Compte 1 : la prière U1 doit revenir intacte !
    await page.locator('#bottom-nav-capsule [data-nav-tab="home"]').click();
    await page.locator('#btn-open-info').click();
    await page.locator('#ios-settings-account-row').click();
    await page.locator('#btn-account-logout').click();
    await page.locator('#btn-dialog-confirm').click();
    await expect(page.locator('#btn-account-submit')).toBeVisible();

    await page.locator('#acc-email-input').fill(u1Email);
    await page.locator('#acc-password-input').fill(pass);
    await page.locator('#btn-account-submit').click();
    await expect(page.locator('#btn-account-sync-now')).toBeVisible();
    await page.keyboard.press('Escape');

    await page.locator('#bottom-nav-capsule [data-nav-tab="carnet"]').click();
    await page.locator('#mp-bento-area [data-mp-open="carnet"]').click();
    await expect(page.locator('#prayers-list')).toContainText(u1Prayer);

    sentinel.assertZeroErrors();
  });

  test('5. Chants sacrés : Titres Apple Music soulignés rouge, BWV 227 (11/11), Requiem K.626 (14/14) & lecteur', async ({ page }) => {
    const sentinel = attachStrictSentinel(page);
    await premarkTourAndEnableAllModules(page);
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(300);

    // Ouvrir Chants sacrés -> onglet Polyphonie
    await page.locator('#btn-open-chants').click();
    await expect(page.locator('#view-chants')).toBeVisible();
    await page.locator('#chants-content button[data-chants-tab="polyphony"]').click();
    await expect(page.locator('.poly-results-host')).toBeVisible();

    // Ouvrir le tiroir Filtres et vérifier le sélecteur de compositeurs (0 "undefined")
    await page.locator('#chants-content .collapsible-trigger-btn').first().click();
    const compOptions = await page.locator('.poly-composer-select option').allTextContents();
    expect(compOptions.length).toBeGreaterThan(500);
    expect(compOptions.some((o) => o.includes('undefined'))).toBe(false);

    // Vérifier Bach — Motet « Jesu, meine Freude » (BWV 227) : EXACTEMENT 11 mouvements séparés !
    const searchInput = page.locator('#chants-content input[type="search"]').first();
    await searchInput.fill('Jesu, meine Freude');
    await page.waitForTimeout(300);
    const bwv227Cards = page.locator('.poly-results-host button[data-poly-work^="tobi-bach-bwv-0227-m"]');
    await expect(bwv227Cards).toHaveCount(11);

    // Vérifier style Apple Music + soulignement rouge sur les titres musicaux
    const titleStyle = await bwv227Cards.first().locator('.music-title-apple').evaluate((el) => {
      const cs = getComputedStyle(el);
      return {
        fontFamily: cs.fontFamily,
        textDecorationLine: cs.textDecorationLine,
        textDecorationColor: cs.textDecorationColor
      };
    });
    expect(titleStyle.fontFamily).toMatch(/-apple-system|SF Pro|Helvetica Neue|BlinkMacSystemFont/i);
    expect(titleStyle.textDecorationLine).toContain('underline');
    expect(titleStyle.textDecorationColor).toBe('rgb(196, 37, 43)');

    // Vérifier Mozart — Requiem en ré mineur (K. 626) : 14 mouvements séparés (incl. Sanctus & Tuba mirum) !
    await searchInput.fill('Requiem en ré mineur');
    await page.waitForTimeout(300);
    const mozReqGroup = page.locator('.poly-collection-group', { hasText: /Requiem en ré mineur \(K\. 626\)/ }).first();
    await expect(mozReqGroup).toBeVisible();
    await expect(mozReqGroup.locator('button[data-poly-work]')).toHaveCount(14);
    await expect(mozReqGroup).toContainText(/Tuba mirum/i);
    await expect(mozReqGroup).toContainText(/Sanctus/i);

    // Ouvrir une partition (I. Introitus) et vérifier rendu SVG, titre Apple Music souligné rouge, barre d'accueil masquée, Tutti & Audio
    await mozReqGroup.locator('button[data-poly-work]').first().click();
    await expect(page.locator('#view-chants .chant-score-box svg').first()).toBeVisible();
    await expect(page.locator('body')).toHaveClass(/is-chant-score-open/);

    const scoreHeadingStyle = await page.locator('#view-chants h1.music-title-apple').evaluate((el) => {
      const cs = getComputedStyle(el);
      return {
        fontFamily: cs.fontFamily,
        textDecorationLine: cs.textDecorationLine,
        textDecorationColor: cs.textDecorationColor
      };
    });
    expect(scoreHeadingStyle.textDecorationLine).toContain('underline');
    expect(scoreHeadingStyle.textDecorationColor).toBe('rgb(196, 37, 43)');
    await assertCleanLayout(page, 'Partition Polyphonie');

    // Tester le tiroir Tutti (mixeur voix par voix)
    const mixerPop = page.locator('#view-chants .satb-popover-panel[aria-label="Mixeur et volume des voix"]');
    const tuttiBtn = page.locator('#view-chants button[data-satb-mixer-toggle="1"]');
    await tuttiBtn.click();
    await expect(mixerPop).toBeVisible();
    expect(await mixerPop.locator('input[type="range"]').count()).toBeGreaterThanOrEqual(4);
    await mixerPop.locator('button', { hasText: 'Fermer' }).click();
    await expect(mixerPop).toHaveClass(/hidden/);

    // Lancer la lecture puis mettre en pause sans erreur Web Audio
    const playBtn = page.locator('#view-chants .chant-dock-play-btn').first();
    await playBtn.click();
    await page.waitForTimeout(350);
    await playBtn.click();

    // Quitter la partition proprement : la barre d'accueil doit réapparaître
    await page.locator('#btn-chants-back').click();
    await expect(page.locator('body')).not.toHaveClass(/is-chant-score-open/);

    // Régression V23.1 : Partitions grégoriennes (Messe du jour + Kyriale + retour conservant le sous-onglet)
    await page.locator('#chants-content button[data-chants-tab="gregorian"]').click();
    await expect(page.locator('#chants-content [data-greg-chant]').first()).toBeVisible();
    await page.locator('#chants-content [data-greg-chant]').first().click();
    await expect(page.locator('#view-chants .chant-score-box svg').first()).toBeVisible();
    await expect(page.locator('body')).toHaveClass(/is-chant-score-open/);
    await page.locator('#btn-chants-back').click();
    await expect(page.locator('body')).not.toHaveClass(/is-chant-score-open/);
    expect(await page.locator('#bottom-tab-bar').evaluate((el) => el.hasAttribute('inert'))).toBe(false);

    // Sous-onglet Kyriale : ouvrir un chant, revenir, et vérifier qu'on reste bien sur Kyriale (plus de renvoi vers Messe du jour)
    await page.locator('#chants-content .collapsible-trigger-btn').first().click();
    await page.locator('#chants-content [data-greg-sub="kyriale"]').click();
    await expect(page.locator('#chants-content [data-greg-chant]').nth(10)).toBeVisible();
    await page.locator('#chants-content [data-greg-chant]').first().click();
    await expect(page.locator('#view-chants .chant-score-box svg').first()).toBeVisible();
    await page.locator('#btn-chants-back').click();
    await expect(page.locator('#chants-content [data-greg-chant]').nth(10)).toBeVisible();

    sentinel.assertZeroErrors();
  });

  test('6. Recherche globale plein texte, Espace Admin (/admin/) & Mode hors-ligne PWA', async ({ page, context }) => {
    let expectingAdminLogin401 = false;
    const sentinel = attachStrictSentinel(page, {
      // Le test négatif d'accès admin avec mauvais mot de passe renvoie volontairement 401
      allowHttpError: (url, status) => expectingAdminLogin401 && url.includes('/api/auth/login') && status === 401,
      allowConsoleError: (txt) => expectingAdminLogin401 && /Failed to load resource:.*401/i.test(txt)
    });
    await premarkTourAndEnableAllModules(page);
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(300);

    // A. Recherche globale plein texte via la Loupe flottante (1A) + titres musicaux soulignés rouge
    await page.locator('#btn-global-search-fab').click();
    const homeSearch = page.locator('#home-search-input');
    await expect(homeSearch).toBeVisible();
    await homeSearch.fill('Jesu meine Freude');
    await expect(page.locator('#home-global-search-results')).toBeVisible();
    const chantHitTitle = page.locator('#home-global-search-results .music-title-apple').first();
    await expect(chantHitTitle).toBeVisible();
    const hitDeco = await chantHitTitle.evaluate((el) => getComputedStyle(el).textDecorationColor);
    expect(hitDeco).toBe('rgb(196, 37, 43)');

    // Recherche Somme / CEC
    await homeSearch.fill('misericorde');
    await expect(page.locator('#home-global-search-results')).toContainText(/Catéchisme|Somme|Bible|Imitation/i);

    // B. Mode hors-ligne (PWA) : l'application continue de naviguer sans erreur non gérée
    await context.setOffline(true);
    await page.locator('#btn-clear-home-search').click();
    await page.locator('#bottom-nav-capsule [data-nav-tab="carnet"]').click();
    await expect(page.locator('#mp-hub-chips')).toHaveCount(0);
    await page.locator('#mp-bento-area [data-mp-open="carnet"]').click();
    await expect(page.locator('#panel-prayers')).toBeVisible();
    await expect(page.locator('#bottom-nav-capsule [data-nav-tab="library"]')).toHaveCount(0);
    await page.locator('#bottom-nav-capsule [data-nav-tab="home"]').click();
    await expect(page.locator('#btn-open-recueil-home')).toBeVisible();
    await page.locator('#bottom-nav-capsule [data-nav-tab="rosary"]').click();
    await expect(page.locator('#view-rosary')).toBeVisible();
    await context.setOffline(false);

    // C. Espace Admin sécurisé (/admin/)
    await page.goto('/admin/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#admin-login-view')).toBeVisible();

    // Mauvais mot de passe -> erreur claire et pas d'accès au tableau de bord
    expectingAdminLogin401 = true;
    await page.locator('#admin-email').fill(ADMIN_EMAIL);
    await page.locator('#admin-password').fill('MauvaisMotDePasse123!');
    await page.locator('#btn-admin-login-submit').click();
    await expect(page.locator('#admin-login-error')).toBeVisible();
    await expect(page.locator('#admin-dashboard-view')).toHaveClass(/hidden/);
    expectingAdminLogin401 = false;

    // Bon mot de passe owner sandbox -> accès complet aux 4 modules Admin
    await page.locator('#admin-password').fill(ADMIN_PASS);
    await page.locator('#btn-admin-login-submit').click();
    await expect(page.locator('#admin-dashboard-view')).toBeVisible();
    await expect(page.locator('#kpi-users-total')).not.toHaveText('—');
    await assertCleanLayout(page, '/admin/ Stats');

    // Onglets Nouveautés, Boîte de réception & E-mail aux utilisateurs
    await page.locator('.admin-tab[data-admin-tab="announcements"]').click();
    await expect(page.locator('#panel-announcements')).toBeVisible();
    await page.locator('#ann-title').fill('Nouveautés E2E V19');
    await page.locator('#ann-version').fill('V19');
    await page.locator('#ann-body').fill('- Test automatisé E2E réussi.');
    await page.locator('#btn-ann-save').click();
    await expect(page.locator('#ann-status-msg')).toBeVisible();

    await page.locator('.admin-tab[data-admin-tab="inbox"]').click();
    await expect(page.locator('#panel-inbox')).toBeVisible();
    await page.locator('.admin-tab[data-admin-tab="broadcast"]').click();
    await expect(page.locator('#panel-broadcast')).toBeVisible();

    // Déconnexion admin propre
    await page.locator('#btn-admin-logout').click();
    await expect(page.locator('#admin-login-view')).toBeVisible();

    sentinel.assertZeroErrors();
  });

  test('7. Recadrage iPhone court (375x548, 320x568) & paysage (667x375) : visite guidée jamais bloquée', async ({ browser }) => {
    const viewports = [
      { name: 'iphone-safari-bars-375x548', width: 375, height: 548 },
      { name: 'iphone-se-320x568', width: 320, height: 568 },
      { name: 'iphone-landscape-667x375', width: 667, height: 375 }
    ];

    for (const vp of viewports) {
      const ctx = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        hasTouch: true,
        isMobile: true
      });
      const p = await ctx.newPage();
      const vpSentinel = attachStrictSentinel(p);

      await p.goto('/', { waitUntil: 'domcontentloaded' });
      const overlay = p.locator('#guided-tour-overlay');
      await expect(overlay, `[${vp.name}] visite guidée attendue`).toBeVisible({ timeout: 6000 });

      const skipBtn = p.locator('#btn-tour-skip');
      const nextBtn = p.locator('#btn-tour-next');
      await expect(skipBtn).toBeVisible();
      await expect(nextBtn).toBeVisible();

      const fit = await p.evaluate(() => {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const card = document.querySelector('#guided-tour-overlay .tour-card')?.getBoundingClientRect();
        const skip = document.getElementById('btn-tour-skip')?.getBoundingClientRect();
        const next = document.getElementById('btn-tour-next')?.getBoundingClientRect();
        const inView = (r) => Boolean(r && r.top >= -1 && r.left >= -1 && r.bottom <= vh + 1 && r.right <= vw + 1);
        return {
          vw,
          vh,
          scrollWidth: document.documentElement.scrollWidth,
          hasOverlayLock: document.body.classList.contains('is-overlay-open'),
          cardOk: inView(card),
          skipOk: inView(skip),
          nextOk: inView(next),
          cardRect: card ? { top: card.top, bottom: card.bottom, left: card.left, right: card.right } : null,
          skipRect: skip ? { top: skip.top, bottom: skip.bottom } : null,
          nextRect: next ? { top: next.top, bottom: next.bottom } : null
        };
      });

      expect(fit.hasOverlayLock, `[${vp.name}] body.is-overlay-open requis`).toBe(true);
      expect(fit.scrollWidth, `[${vp.name}] débordement horizontal`).toBeLessThanOrEqual(fit.vw + 1);
      expect(fit.cardOk, `[${vp.name}] .tour-card hors écran: ${JSON.stringify(fit.cardRect)}`).toBe(true);
      expect(fit.skipOk, `[${vp.name}] #btn-tour-skip hors écran: ${JSON.stringify(fit.skipRect)}`).toBe(true);
      expect(fit.nextOk, `[${vp.name}] #btn-tour-next hors écran: ${JSON.stringify(fit.nextRect)}`).toBe(true);

      // Choisir Temps ordinaire sans erreur ni saut, puis parcourir Étape 1 -> 2 -> Commencer
      const ordCard = overlay.locator('button[data-tour-rite="ordinary"]');
      await ordCard.scrollIntoViewIfNeeded();
      await ordCard.click();
      await expect(ordCard).toHaveAttribute('aria-checked', 'true');

      await expect(overlay).toContainText('Étape 1 / 2');
      await nextBtn.click(); // -> Étape 2
      await expect(overlay).toContainText('Étape 2 / 2');
      await nextBtn.click(); // -> Commencer
      await expect(overlay).toHaveCount(0);

      const postLock = await p.evaluate(() => document.body.classList.contains('is-overlay-open'));
      expect(postLock, `[${vp.name}] is-overlay-open doit être retiré après fermeture`).toBe(false);
      await assertCleanLayout(p, `Accueil après tour (${vp.name})`);

      vpSentinel.assertZeroErrors();
      await ctx.close();
    }
  });

  test('8. Non-régression Carbon High (Sécurité, Ave Maria, URLs/Titres, Mode clair, Bréviaire 1962/1970, Limite 4 sections)', async ({ page, request }) => {
    const sentinel = attachStrictSentinel(page);
    await premarkTourAndEnableAllModules(page);

    // 1) Sécurité serveur local : zéro path traversal / fuite de secrets
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const origin = new URL(page.url()).origin;
    // Marquer comme lue l'annonce sandbox publiée par le test 6 pour éviter une ouverture asynchrone pendant le test 8
    const annResp = await request.get(`${origin}/api/announcements/latest`);
    const latestAnnId = annResp.ok() ? ((await annResp.json())?.latest?.id || '') : '';
    if (latestAnnId) {
      await page.evaluate((id) => localStorage.setItem('mpq_last_seen_announcement', String(id)), latestAnnId);
    }
    for (const badPath of ['//package.json', '/css/../.env', '/css/..%5cworker%5c.dev.vars', '/_headers', '/scripts/backup-accounts.mjs']) {
      const resp = await request.get(`${origin}${badPath}`);
      expect([400, 403, 404]).toContain(resp.status());
    }

    // 2) Accueil Mode clair authentique + carte Aujourd'hui + accès rapide Office
    await page.addInitScript(() => {
      if (sessionStorage.getItem('__t8_init')) return;
      sessionStorage.setItem('__t8_init', '1');
      localStorage.setItem('mpq_theme_mode', 'light');
      localStorage.setItem('mpq_liturgical_rite', '1962');
    });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(350);
    await expect(page.locator('#btn-open-breviary')).toBeVisible();
    await expect(page.locator('#today-card')).toBeVisible();
    const lightBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(lightBg).not.toBe('rgb(11, 17, 40)');

    // 3) Recherche « Ave Maria » via la Loupe flottante (1A) : résultat direct + filtres catégorie + zéro faux positif
    await page.locator('#btn-global-search-fab').click();
    const homeSearch = page.locator('#home-search-input');
    await expect(homeSearch).toBeVisible();
    await homeSearch.fill('Ave Maria');
    await expect(page.locator('#home-global-search-results')).toBeVisible();
    await page.waitForTimeout(450);
    const searchText = await page.locator('#home-global-search-results').textContent();
    expect(searchText).toMatch(/Je vous salue, Marie|Ave Maria/i);
    expect(searchText).not.toMatch(/\bmariage\b|\bJosémaria\b|\bAmarias\b/i);
    await expect(page.locator('#home-search-filters button[data-search-cat="chants"]')).toBeVisible();
    await page.locator('#home-search-filters button[data-search-cat="chants"]').click();
    await expect(page.locator('#home-global-search-results')).toContainText(/Chants sacrés/i);
    await page.locator('#btn-clear-home-search').click();

    // 4) Routage URL (?open=...) + titre dynamique + F5 + Retour direct vers l'Accueil (plus de page Bibliothèque)
    await expect(page.locator('#bottom-nav-capsule [data-nav-tab="library"]')).toHaveCount(0);
    await page.locator('#btn-open-bible-home').click();
    await expect(page.locator('#view-bible')).toBeVisible();
    expect(page.url()).toContain('open=bible');
    await page.locator('#btn-bible-back').click();
    await expect(page.locator('#view-list')).toBeVisible();

    // Deep link & F5 sur ?open=missal
    await page.goto('/?open=missal', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#view-missal')).toBeVisible();
    expect(await page.title()).toContain('Lectures du jour');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('#view-missal')).toBeVisible();

    // 5) Bréviaire 1970 : annonce honnête (jamais 1962 déguisé)
    await page.evaluate(() => localStorage.setItem('mpq_liturgical_rite', 'ordinary'));
    await page.goto('/?open=breviary', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#view-breviary')).toBeVisible();
    await expect(page.locator('#breviary-content')).toContainText(/Liturgie des Heures|1962/i);

    // 6) Accès « Accueil & Barre du bas » depuis Paramètres 4B (Réglages avancés) et limite 4 sections (Accueil + 3) appliquée
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(300);
    await page.locator('#btn-open-info').click();
    await page.locator('#btn-toggle-advanced-settings').click();
    await page.locator('#settings-advanced-drawer [data-open-settings-page="navigation"]').click();
    await expect(page.locator('.ios-settings-subpage[data-settings-page="navigation"]')).toBeVisible();
    const navCountBefore = await page.locator('#bottom-nav-capsule .bottom-tab-btn').count();
    expect(navCountBefore).toBeLessThanOrEqual(4);
    await page.locator('#nav-customizer-list button[data-nav-customize-section="missal"]').click();
    expect(await page.locator('#bottom-nav-capsule .bottom-tab-btn').count()).toBeLessThanOrEqual(4);
    await page.keyboard.press('Escape');

    sentinel.assertZeroErrors();
  });

  test('9. Audit Multilingue 100 % EN & ES (Changement en direct, zéro fuite française, recherche & corpus)', async ({ page }, testInfo) => {
    test.setTimeout(120000);
    const isDesktop = testInfo.project.name === 'desktop';
    const sentinel = attachStrictSentinel(page);
    await premarkTourAndEnableAllModules(page);
    fs.mkdirSync(I18N_SHOT_DIR, { recursive: true });

    const FORBIDDEN_FR_LEAKS = [
      'Ma prière quotidienne',
      'Bibliothèque catholique',
      'Chants sacrés',
      'Recueil de prières',
      'Rechercher dans toute',
      'Écran allumé',
      'Mes intentions',
      'Lectures du jour',
      'Bréviaire',
      'Somme théologique',
      'Catéchisme de l’Église',
      'Mystères du chapelet',
      'Liturgie du jour',
      'Compte local',
      'Aucune prière',
      'Reprendre ma lecture',
      'Mon répertoire actuel',
      'Messe du jour',
      'Mode avion',
      'Synchronisé',
      'Temps ordinaire',
      'Forme ordinaire',
      'Prière d’ouverture',
      'Toutes époques',
      'Tous les temps',
      'Paramètres',
      'Lectures ou Missel complet'
    ];

    const assertNoFrenchLeaks = async (lang, label) => {
      const snap = await page.evaluate(() => {
        const isVisible = (el) => {
          if (!el || el.nodeType !== 1) return false;
          const style = getComputedStyle(el);
          if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        };
        const visibleText = (document.body?.innerText || '').trim();
        const placeholders = Array.from(document.querySelectorAll('input[placeholder], textarea[placeholder]'))
          .filter(isVisible)
          .map((e) => e.getAttribute('placeholder') || '');
        const arias = Array.from(document.querySelectorAll('[aria-label]'))
          .filter(isVisible)
          .map((e) => e.getAttribute('aria-label') || '');
        return {
          title: document.title,
          langAttr: document.documentElement.getAttribute('lang'),
          text: `${visibleText}\n${placeholders.join('\n')}\n${arias.join('\n')}\n${document.title}`
        };
      });
      expect(snap.langAttr, `[${lang} ${label}] <html lang>`).toBe(lang);
      const found = FORBIDDEN_FR_LEAKS.filter((phrase) => snap.text.includes(phrase));
      expect(found, `[${lang} ${label}] Fuites françaises détectées: ${found.join(' | ')}`).toEqual([]);
    };

    const waitAndCheck = async (lang, label, shotName = '') => {
      await page.waitForTimeout(300);
      await assertCleanLayout(page, `${lang} ${label}`);
      await assertNoFrenchLeaks(lang, label);
      if (shotName && isDesktop) {
        await page.screenshot({ path: path.join(I18N_SHOT_DIR, `${shotName}.png`), fullPage: false });
      }
      if (shotName && !isDesktop) {
        await page.screenshot({ path: path.join(I18N_SHOT_DIR, `${shotName}_mobile.png`), fullPage: false });
      }
    };

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(300);

    for (const cfg of [
      {
        lang: 'en',
        expectedHomeTitle: 'My Daily Prayer',
        searchQueries: [
          { q: 'Hail Mary', expectRe: /Hail Mary|Ave Maria/i },
          { q: 'John 3:16', expectRe: /John 3|Jn 3/i },
          { q: 'CCC 2558', expectRe: /2558/ }
        ],
        bibleExpect: /In the beginning God created/i,
        cecExpect: /Great is the mystery of the faith|Prayer is the raising/i,
        summaExpect: /Sacred Doctrine|THEOLOGY/i,
        imitationExpect: /followeth me|walketh not in darkness/i,
        staticCheck: /Privacy|Terms|Page not found/i
      },
      {
        lang: 'es',
        expectedHomeTitle: 'Mi Oración Diaria',
        searchQueries: [
          { q: 'Ave María', expectRe: /Ave María|Dios te salve|Ave Maria/i },
          { q: 'Jn 3, 16', expectRe: /Juan 3|Jn 3/i },
          { q: 'CIC 2558', expectRe: /2558/ }
        ],
        bibleExpect: /En el principio, Dios creó/i,
        cecExpect: /Este es el misterio de la fe|oración/i,
        summaExpect: /Doctrina Sagrada|Sagrada Doctrina|Teología/i,
        imitationExpect: /sígueme|no anda en tinieblas|El que me sigue/i,
        staticCheck: /Privacidad|Condiciones|no encontrada/i
      }
    ]) {
      // Switch live via Settings -> Language (NO reload!)
      if (await page.locator('#sheet-announcements:not(.hidden)').isVisible().catch(() => false)) {
        await page.keyboard.press('Escape');
        await expect(page.locator('#sheet-announcements')).toHaveClass(/hidden/);
      }
      await page.locator('#btn-open-info').click();
      await expect(page.locator('#sheet-info')).toBeVisible();
      await page.locator('#sheet-info [data-open-settings-page="language"]').click();
      await page.locator(`#settings-lang-list [data-lang-choice="${cfg.lang}"]`).click();
      await expect(page.locator('html')).toHaveAttribute('lang', cfg.lang);
      await page.waitForTimeout(450);

      // Check Settings root & subpage
      await page.locator('#btn-settings-sub-back').click();
      await waitAndCheck(cfg.lang, 'Settings', `${cfg.lang}_settings`);
      await page.keyboard.press('Escape');
      await expect(page.locator('#sheet-info')).toHaveClass(/hidden/);

      // Home
      await expect(page).toHaveTitle(cfg.expectedHomeTitle);
      await waitAndCheck(cfg.lang, 'Home', `${cfg.lang}_home`);

      // Live Global Search (via la Loupe flottante 1A)
      await page.locator('#btn-global-search-fab').click();
      const homeSearch = page.locator('#home-search-input');
      await expect(homeSearch).toBeVisible();
      for (const sq of cfg.searchQueries) {
        await homeSearch.fill(sq.q);
        await expect(page.locator('#home-global-search-results')).toBeVisible();
        await expect(page.locator('#home-global-search-results'), `[${cfg.lang}] Search "${sq.q}"`).toContainText(sq.expectRe, { timeout: 10000 });
        await expect(page.locator('#home-global-search-results')).not.toContainText(/\bch\. undefined\b|\bcap\. undefined\b|\bq\. null\b|\bchap\. undefined\b/i);
      }
      await page.locator('#btn-clear-home-search').click();

      // Carnet épuré (liste personnelle) + Mes prières + Neuvaines
      await page.locator('#bottom-nav-capsule [data-nav-tab="carnet"]').click();
      await waitAndCheck(cfg.lang, 'MesPrieresBento');
      await page.locator('#mp-bento-area [data-mp-open="carnet"]').click();
      await waitAndCheck(cfg.lang, 'Carnet');
      await page.locator('#btn-mp-hub-back').click();
      await page.locator('#mp-bento-area [data-mp-open="novenas"]').click();
      await waitAndCheck(cfg.lang, 'Novenas');

      // Recueil de prières (désormais directement sur l'Accueil)
      await page.locator('#bottom-nav-capsule [data-nav-tab="home"]').click();
      await page.locator('#btn-open-recueil-home').click();
      await expect(page.locator('#classic-prayers-overlay')).toBeVisible();
      await waitAndCheck(cfg.lang, 'Recueil');
      await page.keyboard.press('Escape');
      await expect(page.locator('#classic-prayers-overlay')).toHaveCount(0);

      // Intentions
      await page.goto('/?open=intentions', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('#view-intentions')).toBeVisible();
      await waitAndCheck(cfg.lang, 'Intentions');

      // Rosary + Accordion prayers check
      await page.goto('/?open=rosary', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('#view-rosary')).toBeVisible();
      await page.locator('.rosary-guide-card > .rosary-guide-summary').click();
      await page.waitForTimeout(250);
      await waitAndCheck(cfg.lang, 'Rosary');

      // Missal 1962
      await page.evaluate(() => localStorage.setItem('mpq_liturgical_rite', '1962'));
      await page.goto('/?open=missal', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('#missal-content .missal-feast-title')).toBeVisible();
      await waitAndCheck(cfg.lang, 'Missal1962', `${cfg.lang}_missal`);

      // Missal Ordinary Form
      await page.evaluate(() => localStorage.setItem('mpq_liturgical_rite', 'ordinary'));
      await page.goto('/?open=missal', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('#missal-content .missal-feast-title')).toBeVisible();
      await waitAndCheck(cfg.lang, 'MissalOrd');

      // Breviary 1962
      await page.evaluate(() => localStorage.setItem('mpq_liturgical_rite', '1962'));
      await page.goto('/?open=breviary', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('#breviary-content h1')).toBeVisible();
      await waitAndCheck(cfg.lang, 'Breviary');

      // Accueil : tous les modules de la bibliothèque directement accessibles + réorganisation
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('#btn-reorder-home-modules')).toBeVisible();
      await waitAndCheck(cfg.lang, 'HomeModules');

      // Bible (Genesis 1)
      await page.goto('/?open=bible&id=GEN%201', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('#bible-content')).toContainText(cfg.bibleExpect, { timeout: 7000 });
      await waitAndCheck(cfg.lang, 'Bible', `${cfg.lang}_bible`);

      // Catechism (§ 2558)
      await page.goto('/?open=catechism&id=2558', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('#catechism-content')).toContainText(cfg.cecExpect, { timeout: 7000 });
      await waitAndCheck(cfg.lang, 'Catechism');

      // Imitation (1, 1)
      await page.goto('/?open=imitation&id=1:1', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('#imitation-content')).toContainText(cfg.imitationExpect, { timeout: 7000 });
      await waitAndCheck(cfg.lang, 'Imitation');

      // Summa (I q. 1)
      await page.goto('/?open=summa&id=I%20q.%201', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('#summa-content')).toContainText(cfg.summaExpect, { timeout: 7000 });
      await waitAndCheck(cfg.lang, 'Summa');

      // La Prière
      await page.goto('/?open=la-priere', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('#lp-content')).toBeVisible();
      await waitAndCheck(cfg.lang, 'LaPriere');

      // Chants (Gregorian + Polyphony)
      await page.goto('/?open=chants&id=polyphony', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('#chants-content .poly-catalog-meta')).toBeVisible({ timeout: 7000 });
      await waitAndCheck(cfg.lang, 'Chants', `${cfg.lang}_chants`);

      // Static pages (privacy, terms, admin)
      for (const sp of ['/privacy.html', '/terms.html', '/admin/']) {
        await page.goto(sp, { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(250);
        await assertCleanLayout(page, `${cfg.lang} ${sp}`);
        await assertNoFrenchLeaks(cfg.lang, sp);
      }

      // Return home cleanly before next language iteration
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(250);
    }

    // Restore FR cleanly
    await page.evaluate(() => localStorage.setItem('mpq_lang', 'fr'));
    sentinel.assertZeroErrors();
  });

  test('11. V23 Véritas : Symétrie A+/A-, Annuler bug -> Paramètres, Intentions vide, ?open=xyzzy, Missel contraste & cibles >= 40px', async ({ page }) => {
    const sentinel = attachStrictSentinel(page);
    await premarkTourAndEnableAllModules(page);

    // 1. Deep-link inconnu ?open=xyzzy -> retour Accueil + toast explicite
    await page.goto('/?open=xyzzy', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#toast')).toContainText(/introuvable|not found/i, { timeout: 6000 });
    await expect(page.locator('#panel-home')).toBeVisible();

    // 2. Symétrie stricte A+ / A- dans Paramètres > Affichage
    await page.locator('#btn-open-info').click();
    await expect(page.locator('#sheet-info')).toBeVisible();
    await page.locator('#sheet-info [data-open-settings-page="appearance"]').click();
    const lbl = page.locator('#settings-font-size-label');
    const before = (await lbl.textContent())?.trim();
    await page.locator('#btn-settings-font-larger').click();
    const afterPlus = (await lbl.textContent())?.trim();
    expect(afterPlus).not.toBe(before);
    await page.locator('#btn-settings-font-smaller').click();
    const afterMinus = (await lbl.textContent())?.trim();
    expect(afterMinus, 'A+ puis A- doit revenir exactement au palier initial').toBe(before);

    // 3. Ouvrir Signaler un bug depuis Paramètres -> Annuler revient dans Paramètres
    await page.locator('#btn-settings-sub-back').click();
    await page.locator('#btn-toggle-advanced-settings').click();
    await page.locator('#btn-ios-open-feedback').click();
    await expect(page.locator('#sheet-feedback')).toBeVisible();
    await page.locator('#sheet-feedback [data-close-sheet]').click();
    await expect(page.locator('#sheet-info')).toBeVisible();
    await page.keyboard.press('Escape');

    // 4. Copier Intentions vide -> avertissement (jamais succès « copiée »)
    await page.goto('/?open=intentions', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#view-intentions')).toBeVisible();
    await page.locator('#btn-intentions-export').click();
    await expect(page.locator('#toast')).toContainText(/Aucune intention/i);

    // 5. Missel papier : contraste onglet actif « Messe du jour » + 0 cible tactile < 40px
    await page.goto('/?open=missal', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#missal-content .missal-feast-title')).toBeVisible();
    const tabStyle = await page.locator('#btn-missal-mode-daily').evaluate((el) => {
      const cs = getComputedStyle(el);
      return { bg: cs.backgroundColor, color: cs.color, h: el.getBoundingClientRect().height };
    });
    expect(tabStyle.bg, 'Onglet actif Missel doit avoir un fond carmin opaque').not.toBe('rgba(0, 0, 0, 0)');
    expect(tabStyle.bg).not.toBe('rgb(255, 250, 240)');
    expect(tabStyle.h).toBeGreaterThanOrEqual(40);

    const smallButtons = await page.evaluate(() => {
      return Array.from(document.querySelectorAll('#view-missal button, #view-missal input[type="date"]'))
        .filter((el) => {
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
        })
        .filter((el) => el.getBoundingClientRect().height < 40)
        .map((el) => `${el.id || el.className}:${Math.round(el.getBoundingClientRect().height)}`);
    });
    expect(smallButtons, 'Aucune cible tactile < 40px tolérée sur le Missel').toEqual([]);

    sentinel.assertZeroErrors();
  });

  test('12. Alertes techniques anonymes (/api/telemetry/client-error + onglet /admin/)', async ({ page, request }, testInfo) => {
    const sentinel = attachStrictSentinel(page, {
      allowHttpError: (url, status) => url.includes('/api/admin/errors') && (status === 401 || status === 403)
    });

    // Scope isolé par projet/worker pour éviter toute course entre desktop & mobile en parallèle
    const testScope = `audit.test.${testInfo.project.name}`;

    // 1. Signalement public anonyme (doublon -> occurrences = 2, PII nettoyée)
    const errPayload = {
      version: '23.2.0',
      scope: testScope,
      message: 'Boom for user.secret@example.org on https://x.test/p?token=abc123#share=xyz987654',
      view: 'chants'
    };
    const r1 = await request.post('/api/telemetry/client-error', { data: errPayload });
    expect(r1.status()).toBe(200);
    const r2 = await request.post('/api/telemetry/client-error', { data: errPayload });
    expect(r2.status()).toBe(200);

    // 2. Non authentifié -> 401
    const unauth = await request.get('/api/admin/errors');
    expect(unauth.status()).toBe(401);

    // 3. Utilisateur standard -> 403
    const stdEmail = `__audit_test_errstd_${testInfo.project.name}_${Date.now()}@example.test`;
    const regStd = await request.post('/api/auth/register', {
      data: { email: stdEmail, password: 'AuditStdUser-2026!#99' }
    });
    expect(regStd.status()).toBe(201);
    const stdTok = (await regStd.json()).accessToken;
    const forb = await request.get('/api/admin/errors', {
      headers: { Authorization: `Bearer ${stdTok}` }
    });
    expect(forb.status()).toBe(403);

    // 4. Administrateur -> 200 avec PII masquée et occurrences >= 2
    const admLogin = await request.post('/api/auth/login', {
      data: { email: ADMIN_EMAIL, password: ADMIN_PASS }
    });
    expect(admLogin.status()).toBe(200);
    const admTok = (await admLogin.json()).accessToken;
    const okList = await request.get('/api/admin/errors', {
      headers: { Authorization: `Bearer ${admTok}` }
    });
    expect(okList.status()).toBe(200);
    const listData = await okList.json();
    const matched = (listData.items || []).find((it) => it.scope === testScope);
    expect(matched, `Alerte ${testScope} doit apparaître dans /api/admin/errors`).toBeTruthy();
    expect(matched.occurrences).toBeGreaterThanOrEqual(2);
    expect(matched.message).not.toContain('user.secret@example.org');
    expect(matched.message).not.toContain('abc123');
    expect(matched.message).toContain('[email]');

    // 5. Interface /admin/ -> onglet « Alertes bugs », badge visible, résolution
    await page.goto('/admin/', { waitUntil: 'domcontentloaded' });
    await page.locator('#admin-email').fill(ADMIN_EMAIL);
    await page.locator('#admin-password').fill(ADMIN_PASS);
    await page.locator('#btn-admin-login-submit').click();
    await expect(page.locator('#admin-dashboard-view')).toBeVisible();
    await expect(page.locator('#admin-errors-badge')).toBeVisible();
    await page.locator('.admin-tab[data-admin-tab="errors"]').click();
    await expect(page.locator('#panel-errors')).toBeVisible();
    await expect(page.locator('#errors-list-wrap')).toContainText(testScope);
    const card = page.locator('#errors-list-wrap .error-alert-card', { hasText: testScope }).first();
    await card.locator('button').click();
    await expect(page.locator('#errors-list-wrap .error-alert-card', { hasText: testScope })).toHaveCount(0);

    sentinel.assertZeroErrors();
  });

  test('13. Étape 3 UX Universelle (Barre 3 onglets, Réorder, Intentions, Carnet 4 cartes, Missel tiroir, ARDOR/Timings, Croix ronde)', async ({ page }) => {
    const sentinel = attachStrictSentinel(page);
    await premarkTourAndEnableAllModules(page);

    // 1. Accueil : barre du bas Accueil / Carnet / Chapelet (sans Bibliothèque), sans bouton ARDOR isolé, tous modules + réorganisation
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#today-saint-btn')).toBeVisible();
    const navTabs = await page.locator('#bottom-nav-capsule [data-nav-tab]').evaluateAll((els) => els.map((e) => e.getAttribute('data-nav-tab')));
    expect(navTabs).toEqual(['home', 'carnet', 'rosary']);
    await expect(page.locator('#home-shortcuts-group [data-home-section="ardor"]')).toHaveCount(0);
    await expect(page.locator('#btn-open-missal-complete')).toBeVisible();
    await expect(page.locator('#btn-open-bible-home')).toBeVisible();
    await expect(page.locator('#btn-open-recueil-home')).toBeVisible();
    await expect(page.locator('#btn-open-imitation-home')).toBeVisible();
    await expect(page.locator('#btn-open-catechism-home')).toBeVisible();
    await expect(page.locator('#btn-open-summa-home')).toBeVisible();

    // Réorganisation des modules depuis le bas de l'Accueil
    const firstBefore = await page.locator('#home-shortcuts-group [data-home-section]').first().getAttribute('data-home-section');
    await page.locator('#btn-reorder-home-modules').click();
    await expect(page.locator('.home-reorder-ctrls').first()).toBeVisible();
    await page.locator('#home-shortcuts-group [data-move-dir="1"]').first().click();
    await page.locator('#btn-reorder-home-modules').click();
    const firstAfter = await page.locator('#home-shortcuts-group [data-home-section]').first().getAttribute('data-home-section');
    expect(firstAfter).not.toBe(firstBefore);
    await page.locator('#btn-reorder-home-modules').click();
    await page.locator('#btn-reset-home-order').click();
    await page.locator('#btn-reorder-home-modules').click();

    // 2. Paramètres : croix parfaitement ronde (>= 40px) + plus de profils / confort / mettre en avant
    await page.locator('#btn-open-info').click();
    await expect(page.locator('#sheet-info')).toBeVisible();
    const closeBox = await page.locator('.ios-settings-close-orb').boundingBox();
    expect(closeBox).toBeTruthy();
    expect(closeBox.width).toBeGreaterThanOrEqual(40);
    expect(Math.abs(closeBox.width - closeBox.height)).toBeLessThanOrEqual(2);
    await page.locator('#sheet-info [data-open-settings-page="personalize"]').click();
    await expect(page.locator('#personalize-space-host')).toBeVisible();
    await expect(page.locator('#personalize-space-host')).not.toContainText(/profil tout prêt|Confort de lecture|Mettre en avant/i);
    await page.locator('#btn-settings-sub-back').click();
    await page.locator('#sheet-info .ios-settings-close-orb').click();
    await expect(page.locator('#sheet-info')).toHaveClass(/hidden/);

    // 3. Carnet : 4 grandes cartes en grille verticale
    await page.locator('#bottom-nav-capsule [data-nav-tab="carnet"]').click();
    await expect(page.locator('#mp-bento-area .mp-hub-grid-4')).toBeVisible();
    await expect(page.locator('#mp-bento-area [data-mp-open]')).toHaveCount(4);

    // 4. Intentions : pas de case à cocher + formulaire d'ajout SOUS la liste
    await page.goto('/?open=intentions', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#view-intentions')).toBeVisible();
    await expect(page.locator('#intentions-filter-row')).toHaveCount(0);
    const addRes = await page.evaluate(() => {
      const list = document.getElementById('intentions-list');
      const form = document.getElementById('intention-add-form');
      if (!list || !form) return { ok: false };
      return { ok: Boolean(list.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING) };
    });
    expect(addRes.ok).toBe(true);
    await page.locator('#intention-quick-input').fill('Test intention sans case');
    await page.locator('#intention-add-form button[type="submit"]').click();
    await expect(page.locator('#intentions-list .intention-item')).toHaveCount(1);
    await expect(page.locator('#intentions-list .intention-check, #intentions-list input[type="checkbox"]')).toHaveCount(0);

    // 5. Missel : bouton réglages 3 traits uniquement, tiroir fermé par défaut puis ouvrable
    await page.goto('/?open=missal', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#missal-content .missal-feast-title')).toBeVisible();
    await expect(page.locator('#btn-missal-options')).toBeVisible();
    await expect(page.locator('#btn-missal-options')).toHaveText('');
    await expect(page.locator('#missal-options-drawer')).toHaveClass(/hidden/);
    await page.locator('#btn-missal-options').click();
    await expect(page.locator('#missal-options-drawer')).not.toHaveClass(/hidden/);
    await page.locator('#btn-missal-options').click();
    await expect(page.locator('#missal-options-drawer')).toHaveClass(/hidden/);

    // 6. Imitation : plus de bouton « ouvrir un chapitre au hasard »
    await page.goto('/?open=imitation', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#imitation-content')).toBeVisible();
    await expect(page.locator('#imitation-content')).not.toContainText(/hasard|random|azar/i);

    // 7. Chapelet : espacement net entre « Aujourd'hui… » et le sélecteur 15 / 20
    await page.goto('/?open=rosary', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#view-rosary')).toBeVisible();
    const gap = await page.evaluate(() => {
      const sub = document.querySelector('#rosary-today-banner .rosary-today-subtitle, .rosary-today-subtitle');
      const sw = document.querySelector('.rosary-cycle-switch');
      if (!sub || !sw) return 99;
      return sw.getBoundingClientRect().top - sub.getBoundingClientRect().bottom;
    });
    expect(gap).toBeGreaterThanOrEqual(8);

    // 8. Guides de prière : ARDOR rangé dedans + défaut 15 min + vrai ARDOR (Adorer/Remercier/Demander/Offrir/Résolution) + 5 min / 1h30
    await page.goto('/?open=la-priere', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#btn-lp-open-methods')).toBeVisible();
    await page.locator('#btn-lp-open-methods').click();
    await expect(page.locator('#lp-content [data-guide-id="guide-ardor"]')).toBeVisible();
    await page.locator('#lp-content [data-guide-id="guide-matin"]').click();
    await expect(page.locator('#btn-guide-duration')).toContainText('15 min');
    await page.locator('#btn-guide-duration').click();
    await expect(page.locator('#guide-duration-popover')).toBeVisible();
    await page.locator('#guide-duration-popover [data-dur-min="5"]').click();
    await expect(page.locator('.lp-step-card')).toHaveCount(5);
    const fiveMinText = await page.locator('.lp-steps-list').innerText();
    expect(fiveMinText).toMatch(/Ador/i);
    expect(fiveMinText).toMatch(/Remerc/i);
    expect(fiveMinText).toMatch(/Demand/i);
    expect(fiveMinText).toMatch(/Offr/i);
    expect(fiveMinText).toMatch(/R[ée]solut/i);
    await page.locator('#btn-guide-duration').click();
    await page.locator('#guide-duration-popover [data-dur-min="90"]').click();
    await expect(page.locator('#btn-guide-duration')).toContainText('1h30');
    await expect(page.locator('.lp-duration-band-note')).toContainText('1h30');

    // 9. Chants : « Mon répertoire actuel » (chants épinglés) replié par défaut puis dépliable au clic
    await page.goto('/?open=chants', { waitUntil: 'domcontentloaded' });
    const repToggle = page.locator('.chant-repertoire-toggle').first();
    await expect(repToggle).toBeVisible();
    await expect(repToggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('.chant-repertoire-body').first()).toHaveClass(/hidden/);
    await repToggle.click();
    await expect(repToggle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('.chant-repertoire-body').first()).not.toHaveClass(/hidden/);

    sentinel.assertZeroErrors();
  });
});
