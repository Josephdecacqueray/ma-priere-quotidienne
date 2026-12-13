# Guide de Sauvegarde et Restauration des Comptes (Disaster Recovery)

Ce guide explique comment **100 % des comptes utilisateurs** (identifiants, mots de passe hachés PBKDF2, clés de récupération, rôles, prières, neuvaines, intentions, réglages, chants épinglés, abonnements Push, messages et nouveautés) sont protégés et comment tout restaurer en cas d'erreur grave d'une mise à jour ou d'une future IA.

---

## 1. Où sont stockées les sauvegardes ?

Les sauvegardes sont **toujours chiffrées en AES-256-GCM** avant d'être écrites sur disque (aucune donnée personnelle en clair), accompagnées d'une empreinte d'intégrité `SHA-256` et d'un fichier `.manifest.json` sans aucune donnée personnelle.

1. **Sauvegarde automatique quotidienne hors base principale (GitHub Actions — gratuit) :**
   - Le workflow `.github/workflows/backup-accounts-daily.yml` s'exécute automatiquement **chaque nuit à 03h15 UTC** (et peut être déclenché manuellement via l'onglet *Actions* de GitHub).
   - Il se connecte **en lecture seule** à Cloudflare D1, chiffre l'intégralité des comptes, puis stocke l'archive en **artefact privé GitHub** avec **30 jours d'historique** (permettant de remonter avant une corruption silencieuse).
2. **Sauvegarde locale manuelle (avant une grosse modification IA) :**
   - Stockée dans le dossier `backups/` (strictement ignoré par `.gitignore`, jamais poussé sur GitHub).
   - Rétention locale automatique : 30 jours (les 5 plus récentes sont toujours conservées).

---

## 2. Configuration unique de `BACKUP_ENCRYPTION_KEY` (à faire une seule fois)

### Étape A — Générer une clé secrète robuste (64 caractères hexadécimaux)
Dans PowerShell :
```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

### Étape B — Conserver cette clé en lieu sûr (INDISPENSABLE)
- Enregistrez cette clé dans votre **gestionnaire de mots de passe** (ex. Trousseau iCloud / Bitwarden / 1Password) sous le nom `MPQ — BACKUP_ENCRYPTION_KEY`.
- **Sans cette clé, une archive `.mpqbak.enc` est mathématiquement indéchiffrable.**
- Ne la partagez jamais dans un chat, ni dans Git, ni par e-mail non chiffré.

### Étape C — Activer les sauvegardes quotidiennes automatiques sur GitHub
Dans votre dépôt GitHub → **Settings → Secrets and variables → Actions → New repository secret**, ajoutez :
1. `BACKUP_ENCRYPTION_KEY` : la clé de 64 caractères générée ci-dessus.
2. `CLOUDFLARE_API_TOKEN` : un token Cloudflare avec la permission **D1 Read** (lecture seule suffit pour les sauvegardes).
3. `CLOUDFLARE_ACCOUNT_ID` : l'identifiant de votre compte Cloudflare.
4. *(Optionnel)* `CLOUDFLARE_D1_DATABASE_ID` : `e43b2fc1-5654-470d-b26b-84dc2373cc56` (déjà lu automatiquement depuis `worker/wrangler.toml`).

Pour vos sauvegardes manuelles depuis votre PC, vous pouvez créer un fichier `.env.backup` à la racine du projet (ignoré par `.gitignore`) contenant ces 3 variables.

---

## 3. Avant toute grosse modification IA ou migration

Lancez simplement une sauvegarde fraîche en lecture seule avant de démarrer :
```powershell
npm run backup:accounts -- --remote-d1
```
Un fichier horodaté `backups/backup-AAAA-MM-JJ_HH-MM-SS.mpqbak.enc` est créé immédiatement et vérifié.

---

## 4. Les 3 commandes d'urgence pour restaurer 100 % des comptes

En cas de catastrophe (comptes effacés, corruption par une mise à jour ou une IA) :

1. **Récupérer l'archive chiffrée** depuis `backups/` sur votre PC ou depuis **GitHub → Actions → Sauvegarde quotidienne chiffrée des comptes → Artifacts** (choisir une date antérieure à l'incident), puis exporter votre clé dans la session PowerShell :
   ```powershell
   $env:BACKUP_ENCRYPTION_KEY = "VOTRE_CLE_SECRETE_64_CARACTERES"
   ```
2. **Simuler la restauration sans rien écrire (`--dry-run`, actif par défaut)** pour vérifier l'empreinte `SHA-256` et voir exactement combien de comptes et de prières seront restaurés :
   ```powershell
   npm run restore:accounts -- --file .\backups\backup-AAAA-MM-JJ_HH-MM-SS.mpqbak.enc --remote-d1
   ```
3. **Exécuter la restauration réelle** (crée automatiquement un snapshot chiffré `pre-restore-*.mpqbak.enc` avant toute écriture, puis restaure de façon idempotente sans créer de doublons) :
   ```powershell
   npm run restore:accounts -- --file .\backups\backup-AAAA-MM-JJ_HH-MM-SS.mpqbak.enc --remote-d1 --confirm-restore --allow-remote
   ```

*(Pour tester ou restaurer sur une base SQLite locale de développement, remplacez `--remote-d1 --allow-remote` par `--local-db <chemin\vers\base.sqlite>`.)*

---

## 5. Vérifier le dispositif sans toucher à la production

Vous pouvez rejouer à tout moment un **exercice réel de catastrophe simulée** (création de 2 comptes factices → sauvegarde chiffrée → destruction complète de la base locale jetable → vérification échec login → simulation dry-run → restauration réelle → vérification bit-à-bit + connexion fonctionnelle) :
```powershell
npm run test:dr
```
