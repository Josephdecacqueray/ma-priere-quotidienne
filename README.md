# Ma prière quotidienne (V22 — 22.0.0)

Application Web Progressive (PWA) catholique universelle, 100 % utilisable **hors connexion** (iOS, Android, macOS, Windows), trilingue (**français, anglais, espagnol**) et dotée d’une synchronisation cloud optionnelle chiffrée.

## Architecture & Modules (V22)
- **Missel Papier & Messe continue** : Missel romain 1962 (type Barroux, 71 textes + 871 propres) & Forme ordinaire 1970 (`data/ordinaire/ordo-1970.json`) avec **Propres intégrés directement dans l’Ordinaire** (`js/modules/missal-continuous.js`) et interface physique **« Vrai Missel Papier » anti-lumière bleue** (*Papier Jour*, *Papier Bougie*, *Papier Nuit*, rubriques carmin, mode recueillement).
- **Office, Chapelet & Vie spirituelle** : Bréviaire romain 1962 (8 Heures canoniales, tutoiement exclusif, double numérotation des Psaumes), **Chapelet interactif** (5 dizaines × 12 grains, FR/Bilingue/Latin, Oraison finale), 8 modèles de Neuvaines avec rappels (`.ics` + Web Push), Intentions (statut *Exaucée / Action de grâces*), Carnet personnel (notes structurées `# / ## / ###`, PDF, photos, partage `#share=`).
- **Recueil & Bibliothèque sacrée** : 239 prières sourcées de la Tradition, Sainte Bible intégrale (73 livres + Vulgate + actions au verset), Catéchisme de l’Église catholique (2 865 §§ avec liens croisés `§ NNN`), Imitation de Jésus-Christ (114 chapitres + ouverture au hasard), Somme théologique (613 questions), 11 guides *La Prière* & méthode **ARDOR** (minuteur 1-clic + résolution), marque-pages filtrables.
- **Chants sacrés Pro** : **Grégorien niveau *Chant Tools*** (849 chants dont 10 tons psalmodiques romains, gravure Solesmes complète 4 lignes/neumes/custodes) & **5 653 polyphonies sacrées SATB** (gravure d’édition pro, mixeur perceptuel dB, transposition ±6, diapason A4, boucle A–B par mesures, export **WAV 16 bits**).
- **Personnalisation universelle & Liquid Glass iOS 27** : 6 profils de départ (*Essentiel & Clarté*, *Messe & Chapelet*, *Vie liturgique*, *Étude & Bibliothèque*, *Chorale*, *Tout afficher*), mode confort cognitif apaisé (`>= 44 px`), verre optique translucide (Clair / Sombre), compatibilité PWA plein écran iOS/Android (`viewport-fit=cover`, zéro barre grise), zéro dépendance frontend lourde (Vanilla JS ES Modules + IndexedDB + Service Worker `ma-priere-v22-0`).
- **Backend & Sécurité** : Cloudflare Pages (frontend statique, CSP stricte) + Cloudflare Worker `22.0.0` (`worker/src/`) + base D1 SQLite (16 tables, PBKDF2-SHA256, sessions rotatives, Turnstile, sauvegardes AES-256-GCM).

## Démarrage local isolé (sans aucun contact avec la production)
```powershell
.\lancer-local.ps1
```
Le script installe Wrangler et conserve la base D1 locale dans `%USERPROFILE%\.mpq-local-runtime\`, applique les migrations locales et lance le site sur `http://127.0.0.1:4173/`.

## Vérifications & Tests
```powershell
npm run audit:static   # Vérification syntaxique JS/MJS, HTML, CSP et migrations SQL
npm run audit:i18n     # Parité complète FR / EN / ES
npm run validate:data  # Intégrité des corpus liturgiques, bibliques et musicaux
npm run test:unit      # Tests unitaires (liturgie, formatage, tutoiement, personnalisation, sécurité)
npm run test:dr        # Reprise après sinistre (backup chiffré AES-256-GCM + restauration bit-à-bit)
npm run test:audit     # Suite Playwright E2E Desktop + Mobile en sandbox locale isolée
```

## Police optionnelle
Pour activer la police calligraphique des titres du carnet, déposez `ShelleyVolanteScript.ttf` ou `ShelleyVolanteScript.otf` dans `./fonts/` (voir `fonts/README.txt`).
