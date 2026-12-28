#!/usr/bin/env node
/* =========================================================
   ROBOT PLAYWRIGHT EXHAUSTIF BLINK + WEBKIT (npm run test:crawl)
   - RÈGLE N°0 : tourne EXCLUSIVEMENT contre une sandbox locale isolée
     (scripts/audit-webserver.mjs sur ports 4176/8790/9234) — ZERO prod !
   - Teste 3 profils réels :
     1. Blink (Edge/Chromium) — Mobile 390×844 tactile
     2. WebKit (moteur Safari iPhone) — Mobile 390×844 tactile
     3. Blink (Edge/Chromium) — Desktop 1440×900
   - Vérifie après chaque navigation/clic :
     • 0 pageerror, 0 console.error, 0 HTTP >= 400
     • 0 débordement horizontal (scrollWidth <= innerWidth + 1)
     • Texte visible non vide (> 20 car.)
     • #bottom-tab-bar & #app-main non inert hors partition/modale
   ========================================================= */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const externalToolsNodeModules = path.join(os.homedir(), '.mpq-local-runtime', 'audit-tools', 'node_modules');
const localNodeModules = path.join(ROOT, 'node_modules');
const requireFrom = createRequire(import.meta.url);

function loadPlaywright() {
  for (const dir of [externalToolsNodeModules, localNodeModules]) {
    const candidate = path.join(dir, 'playwright');
    if (fs.existsSync(candidate)) return requireFrom(candidate);
  }
  throw new Error('Playwright introuvable dans %USERPROFILE%\\.mpq-local-runtime\\audit-tools\\node_modules\\playwright.');
}

const WEB_PORT = Number(process.env.MPQ_CRAWL_WEB_PORT || 4176);
const API_PORT = Number(process.env.MPQ_CRAWL_API_PORT || 8790);
const INSPECTOR_PORT = Number(process.env.MPQ_CRAWL_INSPECTOR_PORT || 9234);
const BASE_URL = `http://127.0.0.1:${WEB_PORT}`;

function killTree(proc) {
  if (!proc || !proc.pid) return;
  try {
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      proc.kill('SIGTERM');
    }
  } catch { /* ignoré */ }
}

async function waitUrl(url, timeoutMs = 45000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(url);
      if (r.ok) return true;
    } catch { /* en attente */ }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timeout en attendant ${url}`);
}

async function checkInvariants(page, label, { allowInert = false, allowHiddenTabBar = false } = {}) {
  const res = await page.evaluate(() => {
    const html = document.documentElement;
    const bodyTextLen = (document.body?.innerText || '').trim().length;
    const bar = document.getElementById('bottom-tab-bar');
    const main = document.getElementById('app-main');
    const hasOverlay = Boolean(document.querySelector('body > .tour-overlay'));
    const hasBackdrop = !document.getElementById('modal-backdrop')?.classList.contains('hidden');
    return {
      bodyTextLen,
      scrollWidth: html.scrollWidth,
      innerWidth: window.innerWidth,
      barInert: Boolean(bar?.inert || bar?.hasAttribute('inert')),
      mainInert: Boolean(main?.inert || main?.hasAttribute('inert')),
      barHidden: Boolean(bar?.classList.contains('hidden')),
      hasOverlay,
      hasBackdrop
    };
  });
  const issues = [];
  if (res.bodyTextLen < 20) issues.push(`rendu vide (${res.bodyTextLen} car.)`);
  if (res.scrollWidth > res.innerWidth + 1) issues.push(`overflow-x (${res.scrollWidth} > ${res.innerWidth})`);
  if (!allowInert && !res.hasOverlay && !res.hasBackdrop) {
    if (res.barInert) issues.push('#bottom-tab-bar resté inert');
    if (res.mainInert) issues.push('#app-main resté inert');
  }
  if (!allowHiddenTabBar && !res.hasOverlay && !res.hasBackdrop && res.barHidden && res.barInert) {
    issues.push('#bottom-tab-bar masqué ET inert');
  }
  if (issues.length) {
    throw new Error(`[${label}] ${issues.join(' | ')}`);
  }
}

async function clickIfVisible(page, selector, timeout = 8000) {
  const loc = page.locator(selector).first();
  if ((await loc.count()) === 0) return false;
  if (!(await loc.isVisible().catch(() => false))) return false;
  await loc.click({ timeout });
  return true;
}

async function runProfileCrawl(browser, profile) {
  const context = await browser.newContext({
    viewport: profile.viewport,
    hasTouch: profile.hasTouch,
    isMobile: profile.isMobile,
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris'
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);

  const errors = [];
  const visited = [];
  const step = async (name, fn, checkOpts = {}) => {
    await fn();
    await page.waitForTimeout(180);
    await checkInvariants(page, `${profile.name} > ${name}`, checkOpts);
    if (errors.length > 0) {
      throw new Error(`[${profile.name} > ${name}] Erreur(s) runtime :\n${errors.join('\n')}`);
    }
    visited.push(name);
  };

  page.on('pageerror', (err) => errors.push(`PAGEERROR: ${err?.message || err}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`CONSOLE.ERROR: ${msg.text()}`);
  });
  page.on('response', (resp) => {
    if (resp.status() >= 400) errors.push(`HTTP_${resp.status()}: ${resp.url()}`);
  });

  await page.addInitScript(() => {
    try {
      localStorage.setItem('mpq_tour_seen_v1', '1');
      localStorage.setItem('mpq_lang', 'fr');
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

  try {
    // 1. Accueil
    await step('Accueil', async () => {
      await page.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded' });
      await page.locator('#today-saint-btn').waitFor({ state: 'visible' });
      await page.waitForTimeout(300);
    });

    await step('Accueil > Mode déplacer les modules', async () => {
      if (await clickIfVisible(page, '#btn-reorder-home-modules')) {
        await page.locator('.home-reorder-ctrls').first().waitFor({ state: 'visible' });
        await clickIfVisible(page, '#btn-reorder-home-modules');
      }
    });

    await step('Accueil > Messe du jour + Retour', async () => {
      await clickIfVisible(page, '#today-saint-btn');
      await page.locator('#view-missal').waitFor({ state: 'visible' });
      await page.locator('#missal-content .missal-feast-title').waitFor({ state: 'visible' });
      await clickIfVisible(page, '#btn-missal-back');
      await page.locator('#view-list').waitFor({ state: 'visible' });
    });

    // 2. Cartes raccourcis visibles sur l'accueil
    const homeCards = await page.locator('#home-shortcuts-group .shortcut-card, #home-shortcuts-group button').count();
    for (let i = 0; i < Math.min(homeCards, 6); i++) {
      await step(`Accueil > Raccourci #${i + 1}`, async () => {
        await page.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded' });
        await page.locator('#home-shortcuts-group .shortcut-card, #home-shortcuts-group button').nth(i).click();
        await page.waitForTimeout(250);
      }, { allowHiddenTabBar: true });
    }

    // 3. Onglet Carnet + bouton + + hubs
    await step('Carnet > Hub & menu +', async () => {
      await page.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded' });
      await clickIfVisible(page, '#bottom-tab-bar [data-nav-tab="carnet"]');
      await page.locator('#panel-prayers, #mp-hub-view, #btn-add-menu').first().waitFor({ state: 'visible' });
      if (await clickIfVisible(page, '#btn-add-menu')) {
        await page.locator('#sheet-add').waitFor({ state: 'visible' });
        await page.keyboard.press('Escape');
        await page.locator('#sheet-add').waitFor({ state: 'hidden' });
      }
    });

    // 4. Neuvaines depuis le Carnet + nouvelle neuvaine / annuler
    await step('Neuvaines > Modale créer + Annuler', async () => {
      await clickIfVisible(page, '#bottom-tab-bar [data-nav-tab="carnet"]');
      await clickIfVisible(page, '#mp-bento-area [data-mp-open="novenas"]');
      if (await clickIfVisible(page, '#btn-empty-new-novena, #btn-new-novena')) {
        await page.locator('#sheet-novena').waitFor({ state: 'visible' });
        await page.keyboard.press('Escape');
        await page.locator('#sheet-novena').waitFor({ state: 'hidden' });
      }
    });

    // 5. Missel complet (tiroir options fermé par défaut + Messe continue + Papier Jour/Bougie/Nuit + Tout le Missel)
    await step('Missel > Tiroir options, Messe continue & Ambiances Papier', async () => {
      await page.goto(`${BASE_URL}/?open=missal`, { waitUntil: 'domcontentloaded' });
      await page.locator('#missal-content .missal-feast-title').waitFor({ state: 'visible' });
      await clickIfVisible(page, '#btn-missal-options');
      await page.locator('#missal-options-drawer:not(.hidden)').waitFor({ state: 'visible' });
      for (const theme of ['day', 'candle', 'night']) {
        await clickIfVisible(page, `#view-missal [data-paper-theme="${theme}"]`);
      }
      await clickIfVisible(page, '#btn-missal-options');
      await clickIfVisible(page, '#btn-missal-mode-library');
      await page.locator('#missal-library-content').waitFor({ state: 'visible' });
      await page.locator('#missal-library-content .mlib-cat-card, #missal-library-content button').first().waitFor({ state: 'visible', timeout: 8000 });
      const catCount = await page.locator('#missal-library-content .mlib-cat-card, #missal-library-content button').count();
      if (catCount < 3) throw new Error(`Tout le Missel semble incomplet (${catCount} éléments)`);
      await clickIfVisible(page, '#missal-library-content button');
      await page.waitForTimeout(200);
    }, { allowHiddenTabBar: true });

    // 6. Bréviaire (Heures + Langues)
    await step('Bréviaire > Laudes/Complies & FR/BI/LA', async () => {
      await page.goto(`${BASE_URL}/?open=breviary`, { waitUntil: 'domcontentloaded' });
      await page.locator('#view-breviary').waitFor({ state: 'visible' });
      await clickIfVisible(page, '#view-breviary [data-hour="laudes"]');
      await clickIfVisible(page, '#view-breviary [data-hour="complies"]');
      await clickIfVisible(page, '#view-breviary [data-brev-lang="bi"]');
      await clickIfVisible(page, '#view-breviary [data-brev-lang="la"]');
      await clickIfVisible(page, '#view-breviary [data-brev-lang="fr"]');
    }, { allowHiddenTabBar: true });

    // 7. Bible
    await step('Bible > Livre & Chapitre', async () => {
      await page.goto(`${BASE_URL}/?open=bible&id=GEN:1`, { waitUntil: 'domcontentloaded' });
      await page.locator('#bible-content').waitFor({ state: 'visible' });
      await page.waitForTimeout(250);
    }, { allowHiddenTabBar: true });

    // 8. Recueil de prières + Retour direct
    await step('Recueil > Filtre, prière & retour direct', async () => {
      await page.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded' });
      await clickIfVisible(page, '#btn-open-recueil-home');
      if (await page.locator('#classic-prayers-overlay').isVisible().catch(() => false)) {
        await clickIfVisible(page, '#classic-prayers-overlay .classic-item-btn, #classic-prayers-overlay button.classic-row');
        await page.keyboard.press('Escape');
      }
    });

    // 9. La Prière / ARDOR + timings dynamiques, Catéchisme, Somme, Imitation, Chapelet
    await step('La Prière & ARDOR (timings dynamiques)', async () => {
      await page.goto(`${BASE_URL}/?open=la-priere`, { waitUntil: 'domcontentloaded' });
      await page.locator('#lp-content').waitFor({ state: 'visible' });
      await clickIfVisible(page, '#btn-lp-guides-shortcut');
      await clickIfVisible(page, '#lp-content [data-guide-id="guide-matin"]');
      if (await clickIfVisible(page, '#btn-guide-duration')) {
        await page.locator('#guide-duration-popover:not(.hidden)').waitFor({ state: 'visible' });
        await clickIfVisible(page, '#guide-duration-popover [data-dur-min="30"]');
      }
    }, { allowHiddenTabBar: true });

    await step('Catéchisme §2558', async () => {
      await page.goto(`${BASE_URL}/?open=catechism&id=2558`, { waitUntil: 'domcontentloaded' });
      await page.locator('#catechism-content').waitFor({ state: 'visible' });
    }, { allowHiddenTabBar: true });

    await step('Somme théologique I q.1', async () => {
      await page.goto(`${BASE_URL}/?open=summa&id=I%20q.%201`, { waitUntil: 'domcontentloaded' });
      await page.locator('#summa-content').waitFor({ state: 'visible' });
    }, { allowHiddenTabBar: true });

    await step('Imitation 1,1', async () => {
      await page.goto(`${BASE_URL}/?open=imitation&id=1:1`, { waitUntil: 'domcontentloaded' });
      await page.locator('#imitation-content').waitFor({ state: 'visible' });
    }, { allowHiddenTabBar: true });

    await step('Chapelet (sans compteur de grains)', async () => {
      await page.goto(`${BASE_URL}/?open=rosary`, { waitUntil: 'domcontentloaded' });
      await page.locator('#view-rosary').waitFor({ state: 'visible' });
      const hasBeads = await page.locator('#rosary-beads, .rosary-bead-counter').count();
      if (hasBeads > 0) throw new Error('Compteur de grains inattendu détecté sur Chapelet');
      await clickIfVisible(page, '.rosary-pill[data-rosary-filter="douloureux"]');
    }, { allowHiddenTabBar: true });

    // 10. Chants sacrés (Grégorien profond + Polyphonie)
    await step('Chants > Grégorien Messe du jour (SVG + Retour non-inert)', async () => {
      await page.goto(`${BASE_URL}/?open=chants&id=gregorian`, { waitUntil: 'domcontentloaded' });
      await page.locator('#chants-content').waitFor({ state: 'visible' });
      const firstPiece = page.locator('#chants-content .chant-list-item, #chants-content .chant-card-btn').first();
      if (await firstPiece.isVisible().catch(() => false)) {
        await firstPiece.click();
        await page.waitForTimeout(350);
        const svgCount = await page.locator('#chants-content svg').count();
        if (svgCount < 1) throw new Error('Partition grégorienne sans SVG');
        await clickIfVisible(page, '#btn-chants-back');
        await page.waitForTimeout(200);
      }
    });

    await step('Chants > Grégorien Kyriale (maintien sous-onglet au Retour)', async () => {
      await page.goto(`${BASE_URL}/?open=chants&id=gregorian`, { waitUntil: 'domcontentloaded' });
      await page.locator('#chants-content').waitFor({ state: 'visible' });
      const kyrialeTab = page.locator('#chants-content button:has-text("Kyriale")').first();
      if (await kyrialeTab.isVisible().catch(() => false)) {
        await kyrialeTab.click();
        await page.waitForTimeout(250);
        const firstKyr = page.locator('#chants-content .chant-list-item, #chants-content .chant-card-btn').first();
        if (await firstKyr.isVisible().catch(() => false)) {
          await firstKyr.click();
          await page.waitForTimeout(300);
          await clickIfVisible(page, '#btn-chants-back');
          await page.waitForTimeout(200);
          const stillActive = await kyrialeTab.getAttribute('aria-pressed') === 'true'
            || (await kyrialeTab.getAttribute('class') || '').includes('active')
            || await page.locator('#chants-content button:has-text("Kyriale").active').count() > 0;
          if (!stillActive) throw new Error('Sous-onglet Kyriale perdu après Retour');
        }
      }
    });

    await step('Chants > Polyphonie (SVG + Retour non-inert)', async () => {
      await page.goto(`${BASE_URL}/?open=chants&id=polyphony`, { waitUntil: 'domcontentloaded' });
      await page.locator('#chants-content .poly-catalog-meta').waitFor({ state: 'visible' });
      const firstWork = page.locator('#chants-content .chant-list-item, #chants-content .chant-card-btn').first();
      if (await firstWork.isVisible().catch(() => false)) {
        await firstWork.click();
        await page.waitForTimeout(450);
        const svgCount = await page.locator('#chants-content svg').count();
        if (svgCount < 1) throw new Error('Partition polyphonique sans SVG');
        await clickIfVisible(page, '#btn-chants-back');
        await page.waitForTimeout(200);
      }
    });

    // 11. Recherche globale
    await step('Recherche globale (Pater + Échap)', async () => {
      await page.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded' });
      const sInput = page.locator('#home-search-input');
      if (await sInput.isVisible().catch(() => false)) {
        await sInput.fill('Pater');
        await page.waitForTimeout(350);
        await sInput.fill('');
        await page.keyboard.press('Escape');
      }
    });

    // 12. Réglages (racine + sous-pages)
    await step('Réglages > Sous-pages', async () => {
      await page.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded' });
      await page.locator('#btn-open-info').click();
      await page.locator('#sheet-info').waitFor({ state: 'visible' });
      const pages = ['personalize', 'liturgy', 'appearance', 'language', 'audio', 'help'];
      for (const p of pages) {
        const row = page.locator(`#sheet-info [data-open-settings-page="${p}"]`);
        if (await row.isVisible().catch(() => false)) {
          await row.click();
          await page.waitForTimeout(120);
          await clickIfVisible(page, '#btn-settings-sub-back');
        }
      }
      await page.keyboard.press('Escape');
    });

    // 13. Portail /admin/
    await step('Portail /admin/', async () => {
      await page.goto(`${BASE_URL}/admin/`, { waitUntil: 'domcontentloaded' });
      await page.locator('#admin-login-form').waitFor({ state: 'visible' });
    }, { allowHiddenTabBar: true });

    return { profile: profile.name, viewport: `${profile.viewport.width}x${profile.viewport.height}`, visited: visited.length, ok: true };
  } finally {
    await context.close();
  }
}

async function main() {
  const pw = loadPlaywright();
  const serverProc = spawn(process.execPath, [path.join(ROOT, 'scripts', 'audit-webserver.mjs')], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      MPQ_AUDIT_WEB_PORT: String(WEB_PORT),
      MPQ_AUDIT_API_PORT: String(API_PORT),
      MPQ_AUDIT_INSPECTOR_PORT: String(INSPECTOR_PORT)
    }
  });
  serverProc.stdout?.resume();
  serverProc.stderr?.resume();

  const profiles = [
    { name: 'Blink Mobile', type: 'chromium', launchOpts: { channel: 'msedge', headless: true }, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
    { name: 'WebKit Mobile', type: 'webkit', launchOpts: { headless: true }, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
    { name: 'Blink Desktop', type: 'chromium', launchOpts: { channel: 'msedge', headless: true }, viewport: { width: 1440, height: 900 }, hasTouch: false, isMobile: false }
  ];

  const summary = [];
  let failed = false;

  try {
    await waitUrl(`${BASE_URL}/health`, 45000);
    for (const profile of profiles) {
      const browser = await pw[profile.type].launch(profile.launchOpts);
      try {
        console.log(`[crawl] Démarrage ${profile.name} (${profile.viewport.width}x${profile.viewport.height})...`);
        const res = await runProfileCrawl(browser, profile);
        summary.push(res);
        console.log(`[crawl] OK — ${res.profile}: ${res.visited} étapes vérifiées (0 erreur).`);
      } catch (err) {
        failed = true;
        summary.push({ profile: profile.name, viewport: `${profile.viewport.width}x${profile.viewport.height}`, visited: 0, ok: false, error: err.message });
        console.error(`[crawl] ÉCHEC — ${profile.name}: ${err.message}`);
      } finally {
        await browser.close();
      }
    }
  } finally {
    killTree(serverProc);
  }

  console.log('\n================ RÉSUMÉ CRAWLER BLINK + WEBKIT ================');
  for (const row of summary) {
    console.log(`  ${row.ok ? 'PASS' : 'FAIL'} | ${row.profile.padEnd(14)} | ${row.viewport.padEnd(9)} | ${row.ok ? `${row.visited} étapes` : row.error}`);
  }
  if (failed) process.exit(1);
}

main().catch((err) => {
  console.error('[crawl] Erreur fatale:', err?.message || err);
  process.exit(1);
});
