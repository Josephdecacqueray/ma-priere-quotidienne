# AGENTS.md — Règles impératives de protection des comptes et du dépôt

**AVERTISSEMENT CRITIQUE : DE VRAIS UTILISATEURS ONT DES COMPTES ACTIFS SUR CE SITE EN PRODUCTION.**
Toute IA, tout agent autonome ou tout script exécuté dans ce dépôt **DOIT** respecter sans exception les règles suivantes.

## 1. Sanctuarisation absolue de la base de production (HARD STOP)
- **Base de production** : Cloudflare D1 `ma_priere_db` (`worker/wrangler.toml`), API `https://ma-priere-api.ma-priere-quotidienne.workers.dev`.
- **INTERDICTION FORMELLE** d'exécuter `wrangler d1 execute --remote`, `wrangler d1 migrations apply --remote`, ou d'envoyer des requêtes de test/écriture/Playwright contre la production sans autorisation explicite et sauvegarde vérifiée préalable.
- Tous les tests locaux (unitaires, Disaster Recovery, Playwright) doivent utiliser une base SQLite/D1 **locale, isolée et jetable** (hors dossier Google Drive) avec des comptes préfixés `__audit_test_`.

## 2. Interdiction absolue des opérations destructives sur les comptes
- **Interdit sans exception** : `DROP TABLE`, `TRUNCATE`, `DELETE` massif, `migrate reset`, `git push --force`, suppression ou renommage destructif d'une colonne/table de `users`, `prayers`, `novenas`, `intentions`, `rosary_state`, `settings`, `push_subscriptions`, `feedback_messages`, `announcements`.
- Toute nouvelle migration dans `worker/migrations/` doit être **strictement additive et rétro-compatible** (`CREATE TABLE IF NOT EXISTS`, `ALTER TABLE ... ADD COLUMN ... DEFAULT ...`).
- Avant toute modification touchant `worker/migrations/`, `worker/src/auth.js`, `worker/src/sync.js`, `js/db.js`, `js/auth.js` ou `js/sync.js` :
  1. Exiger ou vérifier qu'une sauvegarde chiffrée récente (`npm run backup:accounts`) existe.
  2. Exécuter `npm run audit:static` et `npm run test:dr` en local avant tout déploiement.

## 3. Zéro fuite de secrets ou de données personnelles
- Ne **jamais** commiter ni afficher en clair : `.env`, `.dev.vars`, `BACKUP_ENCRYPTION_KEY`, `backups/`, `*.mpqbak.enc`, `*.manifest.json`, clés privées, dumps de comptes utilisateurs.
- Ne **jamais** créer `node_modules/`, `.wrangler/` ni d'artefacts Playwright dans le dossier du dépôt synchronisé sur Google Drive.

## 4. Qualité & Vérification avant tout push
- Interdiction totale des contournements (`@ts-ignore`, `eslint-disable`, `catch {}` masquant une erreur critique, `test.skip`).
- Avant tout `git push`, exécuter et valider à 100 % en local :
  1. `npm run audit:static`
  2. `npm run test:dr`
  3. `npm run test:audit`
- **Annonces applicatives lors d'une mise à jour (directive propriétaire)** : à chaque publication d'une nouvelle version, supprimer la dernière annonce publiée dans `announcements` (automatique via `worker/src/admin.js` lors de la publication d'une nouvelle annonce, et vérifié lors des releases).
