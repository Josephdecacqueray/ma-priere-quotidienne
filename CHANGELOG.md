# Changelog — Ma prière quotidienne

## V24.2 (24.2.0) — 2026-12-29
- **Correctif Notifications Push (CORS multi-origines)** : autorisation explicite de `https://ma-priere-quotidienne.pages.dev` et `https://josephdecacqueray.github.io` dans `worker/wrangler.toml`, et remontée exacte des erreurs réseau/HTTP dans `js/config.js`, `js/push.js` et `js/app.js`.
- **Décalage sous le flou iOS en mode appli (PWA standalone)** : abaissement uniforme de l’interface (`--standalone-top: calc(env(safe-area-inset-top, 0px) + 28px)`) sans double marge sur *Carnet* et en préservant les doigts de la Sainte Vierge sur l’Accueil.
- **Missel & 7 Sacrements 100 % complets (latin + français)** : suppression de toutes les troncatures (`…`, `etc.`), nettoyage complet des artefacts OCR, Ordinaire 1970 (Prière eucharistique II intégrale) et Propres du Canon 1962 complétés.
- **Nouvelle 8ᵉ catégorie « Exorcismes & Délivrance » (FR / EN / ES)** : 5 textes complets (cadre canonique `CIC can. 1172` + Psaume 53, grandes prières de protection et délivrance, Psaume 90 & Éphésiens 6, eau bénite & bénédiction du foyer, renonciation baptismale), portant *Tout le Missel* à **8 catégories / 76 textes**.
- Service Worker `ma-priere-v24-2`, Worker API `24.2.0`.

## V24.1 (24.1.0) — 2026-12-29
- **Carnet relevé & barre de flou iOS réduite au minimum** : suppression du double décalage en haut de *Carnet* (`Carnet` + `+` remontent juste sous la barre d’état) et limitation stricte du bouclier à `env(safe-area-inset-top)`.
- **Chants épinglés repliés par défaut** : *Mon répertoire actuel* démarre fermé avec le compteur et un chevron clair (`▸` / `▾`).
- **Méthode ARDOR authentique (FR / EN / ES)** : correction des 13 guides ARDOR et des 20 guides adaptatifs selon la vraie trame **Adorer · Remercier · Demander (pardon et grâces) · Offrir · Résolution**, zéro lettre répétée ni manquante, zéro étape en doublon sur toutes les durées (`5 min` → `2h`), et compteur `totalGuides: 23` corrigé en EN/ES.
- **Correctifs Notifications Push (iPhone / Safari)** : demande de permission synchrone au clic avant tout `await`, normalisation des clés Safari (`=`, `+`, `/`) côté Worker + autorisation `push.apple.com`, ré-enregistrement automatique du Service Worker si absent, et messages d’erreur précis (plus remontée anonyme dans `/admin/ → Alertes bugs`).
- **Correctifs Synchronisation Google Drive** : préchargement silencieux de Google Identity Services dès l’ouverture de *Compte*, autorisations CSP ajoutées (`oauth2.googleapis.com` & `apis.google.com` dans `_headers` et `index.html`), gestion des erreurs `popup_failed_to_open` / `popup_closed`, et relance automatique `prompt: 'consent'`.
- **Surveillance automatique 24h/24** : workflow GitHub Actions en lecture seule (`.github/workflows/uptime-monitor.yml`) contrôlant toutes les 15 minutes les 5 points critiques (Cloudflare Pages, Service Worker, Worker `/health`, `/api/config`, GitHub Pages) avec alerte e-mail automatique en cas de panne.
- Service Worker `ma-priere-v24-1`, Worker API `24.1.0`.

## V24 (24.0.0) — 2026-12-28
- **Refonte UX Universelle & Navigation simplifiée** :
  - **Tous les modules de la bibliothèque directement sur l’Accueil** (*Tout le Missel*, *Bréviaire*, *La Prière*, *Recueil (239)*, *Chants*, *Sainte Bible*, *Catéchisme*, *Somme*, *Imitation*) et suppression de la page intermédiaire *Bibliothèque*.
  - **Réorganisation libre** depuis le bas de l’Accueil (**« Déplacer les modules »** avec flèches `↑` / `↓`, sauvegardée localement + synchronisée dans le cloud, avec réinitialisation).
  - **Barre principale épurée** : `Accueil · Carnet · Chapelet` (+ Loupe de recherche).
  - **Carnet à 4 grandes cartes équilibrées** (*Mes prières*, *Mes intentions*, *Mes neuvaines*, *Mes marque-pages*) occupant proprement tout l’écran sans coupure de sous-titre.
  - **Intentions de prière simplifiées** : suppression de la case à cocher et déplacement du formulaire d’ajout **en bas**, sous la liste.
  - **Réglages allégés & bouton `×` rond** : retrait des profils tout prêts, de *Confort de lecture & Clarté* et de *Mettre en avant sur mon Accueil* ; fermeture des Paramètres en vrai cercle `44×44 px`.
  - **Missel, Chapelet & Imitation** : bouton réglages unique en haut à droite du Missel (3 curseurs sans texte) avec tiroir fermé par défaut ; espacement dégagé sous *« Aujourd’hui… »* dans le Chapelet ; retrait du bouton « Ouvrir un chapitre au hasard » dans l’Imitation.
  - **Verre optique cristal & décalage iPhone PWA** : boutons *Fermer*, *Lire ›*, *+* et secondaires nettoyés avec un seul filet spéculaire `1px` ; décalage vers le bas des éléments supérieurs en mode appli pour rester lisibles sous le flou natif iOS (`UIScrollEdgeEffect`).
- **23 accompagnements de vie chrétienne & durées adaptatives** :
  - Intégration de la méthode **ARDOR** en tête de *La Prière → Méthodes & Plans de prière* (retrait du bouton isolé sur l’Accueil).
  - Ajout de **12 nouveaux guides** (matin, milieu de journée, soir, avant/après Messe & Communion, avant/après Confession, épreuve, maladie, discernement, couple/famille, défunts — 23 guides en FR/EN/ES).
  - Sélecteur de durée **`15 min ▾`** en haut à droite (**9 durées : `5, 10, 15, 20, 30, 45, 60 min, 1h30, 2h`**) recalculant les étapes avec somme exacte et les 5 piliers ARDOR garantis.
- **Fiabilisation professionnelle, Alertes bugs & CI** :
  - ESLint 9 (`npm run lint`), TypeScript `checkJs` client + Worker (`npm run typecheck`), robot Playwright Blink + WebKit (`npm run test:crawl`) et contrôle CI GitHub Actions complet avant déploiement Pages.
  - Journalisation anonyme des erreurs techniques (zéro donnée personnelle, migration additive `0009_client_errors.sql`) + 5e onglet **« Alertes bugs »** dans `/admin/`.
  - **Remplacement automatique de l’annonce précédente** : la publication d’une nouvelle annonce supprime automatiquement l’ancienne annonce publiée (et suppression de l’ancienne annonce V21 lors du passage en V24).
  - Service Worker `ma-priere-v24-0`, Worker API `24.0.0`.

## V23.1 (23.1.0) — 2026-12-28
- **Partitions grégoriennes & barre basse** : correction du plantage à l’ouverture de 100 % des partitions grégoriennes (`sysIdx` → `sIdx` dans `js/modules/chant-audio-svg.js`) + protection `setScoreChromeMode(false)` dans `js/modules/chants.js` empêchant tout blocage de la barre basse (`inert`) en cas d’erreur de rendu.
- **Correctif latent `getRenderedSystemCount`** : remplacement de la référence `renderedCount` supprimée par `systemMeta.filter((sm) => sm.rendered).length`.
- **Barre de lecture polyphonique (retour à la ligne)** : remplacement du calcul de ligne fixe par une recherche dichotomique `findSystemIndexForBeat(beat)` sur les bornes réelles `[fromBeat, toBeat)` des systèmes à nombre de mesures variable (*Spring-and-Rod*), borne des clics en bord droit de portée, et synchronisation exacte du compteur `Mes. X / Y` du dock.
- **Historique des sous-onglets Chants** : synchronisation de l’historique (`onReplaceHistory`) lors des changements de sous-onglets grégoriens (*Kyriale*, *Hymnes & Antiennes*, *Tons psalmodiques*) et regroupements polyphoniques (`polyGroupBy`) afin de conserver l’onglet actif au retour arrière.
- Service Worker `ma-priere-v23-1`.

## V23.0 (23.0.0) — 2026-12-27
- **Vérité liturgique 1962 & 1970 (Missel, Bréviaire, Tout le Missel, Somme, Chants)** :
  - **Missel 1962** : suppression de l’affichage indu du texte complet du *Gloria* aux dimanches d’Avent/Carême (dont *Gaudete* et *Lætare*), nettoyage des marqueurs bruts `!!` dans le Canon romain, traductions françaises complètes des collectes manquantes (ex. St Damase) et commémorations (*Octave de la Nativité* et *Commemoratio Oratio*), harmonisation des rubriques de l’Offertoire, de la Préface, de la Communion et du Dernier Évangile, ainsi que de la Forme ordinaire 1970 (`data/ordinaire/ordo-1970.json`).
  - **Bréviaire 1962** : ouverture authentique de Complies (*Jube, domne*, lecture brève 1 P 5, 8-9, *Confiteor*), complétude des Petites heures, dates et couleurs liturgiques exactes (dont *Gaudete* rose) et correction à 100 % du tutoiement liturgique sur le psautier et les 343 propres.
  - **Somme théologique & Tout le Missel** : remise en ordre scolastique exacte (Objections → *Sed contra* → *Respondeo* → Réponses aux objections) sur 2 985 articles (zéro `JesusMarie.com`, zéro `:` orphelin), **Litanies de Lorette** complètes à 69/69 invocations (dont les 3 invocations ajoutées en 2020), *Messe pour les époux* (`mass-pro-sponsis`) et complétude des 71 textes du Missel.
  - **Recherche globale** : recherche exacte par guillemets (`"Ave Maria"`) et catégories filtrantes strictement disjointes dont la somme égale exactement le total affiché.
- **Durcissement Sécurité Backend, Auth, RGPD & Disaster Recovery (Migration additive `0008_security_hardening.sql`)** :
  - **Refresh token exclusivement en cookie `HttpOnly` (`mpq_rt`)** : suppression totale des jetons de rafraîchissement des corps JSON et de `localStorage` ; rotation avec fenêtre de grâce 15 s (`409`) et révocation de famille sur réutilisation (`401`).
  - **Purge atomique à la déconnexion & anti-résurrection** : révocation serveur + nettoyage local complet + tombstones RGPD effaçant toute PII (`account_tombstones`).
  - **Protection comptes, Admin & Push** : vérification e-mail obligatoire avant synchronisation cloud et push (`403 EMAIL_NOT_VERIFIED`), verrouillage HMAC à 5 tentatives, step-up de ré-authentification admin après 10 min (`428` + `/api/admin/reauth`), verrouillage par IP (sans bloquer la victime légitime), anti-énumération constant-time sur inscription/mot de passe oublié, validation stricte des charges de sync (`422`), protection anti-détournement d’endpoint Push (`409`), opt-in explicite pour les communications admin, politique de confidentialité trilingue (`privacy.html` FR/EN/ES) et chiffrement des sauvegardes DR porté à `scrypt N=65536`.
  - Épinglage par SHA des GitHub Actions workflows.
- **Fluidité Frontend, Accessibilité, Mobile WebKit/Blink & Service Worker** :
  - Cibles tactiles `>= 44 px` vérifiées sur 100 % des 13 écrans (WebKit iPhone 15 / iPhone SE 320 / Paysage 667 et Blink Android Pixel 7 / Galaxy S9+), contraste AAA (`9,34:1`) sur les onglets actifs du Missel papier, carte de visite guidée 100 % opaque (`#FAF6EE` / `#161B28`) avec arrière-plan `inert`, échelle `z-index` sémantique (zéro `2147483647`), et retrait des `backdrop-filter` coûteux sur les cartes défilantes.
  - Diagnostic circulaire `js/error-log.js`, dates locales unifiées (`localTodayIso`) avec rafraîchissement à minuit, récupération propre des imports dynamiques échoués et écran de secours au démarrage, boutons `A-`/`A+` symétriques par pas de 1 px (13–22 px), cohérence des retours modales (`sheetReturnTo`), liens `?open=` inconnus gérés sans erreur, garde-fous sur export d’intentions vide et installation PWA manuelle.
  - Service Worker `ma-priere-v23-0` (App Shell léger, nettoyage scopé `ma-priere-*`, cache borné à 360 entrées, blocage `/admin/` sur clic notification), Worker API `23.0.0`, 456 clés i18n FR/EN/ES à parité 100 %.

## V22.7 (22.7.0) — 2026-12-26
- **Recueil de prières déplacé dans Bibliothèque** : retrait du Recueil des 239 prières de l’écran **Carnet** (et du bas de la liste des prières) et intégration à égalité dans la rubrique *Liturgie, Chants & Prières* de **Bibliothèque** (avec retour direct vers Bibliothèque).
- **Épuration de l’écran Carnet** : suppression de la rangée de gros boutons-pilules en haut de la page *Carnet* (`Tout / Carnet / Neuvaines / Intentions`) ; navigation épurée vers *Mes prières* et *Mes neuvaines* avec bouton retour `‹ Carnet` et en-tête unique sans doublon.
- Service Worker `ma-priere-v22-7` et Worker API `22.7.0`.

## V22.6 (22.6.0) — 2026-12-26
- **Gravure polyphonique d’édition niveau Bärenreiter Urtext (`BA 5132`)** :
  - Extension complète du module hors-ligne `js/modules/chant-glyphs.js` à **44 glyphes SMuFL Steinberg Bravura** : têtes de notes calligraphiques pleines (`noteheadBlack`, `noteheadHalf`, `noteheadWhole`, `noteheadDoubleWhole`), point d’augmentation (`augmentationDot`), crochets calligraphiques (`flag8th/16th/32nd` haut/bas), crochet choral gravé (`bracketTop`/`bracketBottom`), chiffres de mesure gravés (`timeSig0`–`timeSig9`, `C`, `₵`), silences complets (`restWhole` à `rest32nd` + points), parenthèses de précaution (`accidentalParensLeft/Right`) et points d’orgue (`fermataAbove`).
  - **Décomposition rythmique intra-mesure exacte** : les durées non canoniques (ex. `2,5` temps à la Basse de Bach BWV 227) sont automatiquement gravées en valeurs liées exactes (`blanche liée à croche`) avec respect de la barre médiane en 4/4.
  - **Espacement ressort-et-tige (*Spring-and-Rod*) + découpage dynamique des systèmes** : calcule les largeurs réelles des paroles, altérations et rythmes pour garantir **0 chevauchement de syllabes** (même sur les fugues denses en doubles croches) et un espacement vertical compact sans collision.
  - **Ligatures vocales & liaisons calligraphiques effilées** : parallélogrammes pleins inclinés (mélismes sur demi-mesure, doubles croches alignées au temps, syllabes distinctes à crochets séparés), liaisons de prolongation intra- et inter-mesures et liaisons de mélisme (*slurs*) en double courbe de Bézier effilée évitant têtes, hampes, points et paroles, lignes d’extension continues sur la ligne de base, et points d’orgue unanimes sur les cadences de chorals.
  - Présentation feuille blanche d’imprimerie plein-bord sur mobile (`320 px`+) et mode sombre soigné.
- Service Worker `ma-priere-v22-6` et Worker API `22.6.0`.

## V22.5 (22.5.0) — 2026-12-26
- **Clés et gravure polyphonique SMuFL Bravura** : remplacement des clés filaires par les véritables glyphes vectoriels calligraphiques pleins Steinberg Bravura (`gClef`, `gClef` + `8` italique ténor, `fClef`, `cClef`, altérations `#`/`b`/`♮`, silences `soupir`/`demi-soupir`/`quart de soupir`, points d’orgue et chiffrages `C`/`₵` alla breve), 100 % SVG pur hors ligne (`js/modules/chant-glyphs.js`).
- **Partitions grégoriennes 100 % Solesmes / Exsurge (*greciliae*)** : refonte complète de `renderGregorianInteractiveScore()` reproduisant fidèlement la mise en page *Chant Tools* / *Liber Usualis* — lettrine monumentale avec annotation liturgique en petites capitales (`INTR.` / `VIII`) et majuscules de 1re syllabe, source rubriquée en carmin, 33 glyphes vectoriels Exsurge (*DoClef*, *FaClef*, *Porrectus1–4* courbes, *PodatusLower/Upper*, *Torculus*, *Clivis*, *PunctumInclinatum*, *Quilisma*, *Oriscus*, *Stropha*, *Liquescents*, *VirgaLong*, *Mora* double, *VerticalEpisema*, *Custos*), justification pleine largeur avec custos au bord droit, rubriques carmin (`*`, `†`, `Ps.`, `℣.`, `℟.`), échelle lisible sur mobile (`viewBox 460`) et mode sombre soigné.
- Service Worker `ma-priere-v22-5` (pré-cache incluant `./js/modules/chant-glyphs.js`) et Worker API `22.5.0`.

## V22.4 (22.4.0) — 2026-12-26
- **Portrait de La Vierge en prière** : hauteur ajustée (`282–300 px` sur iPhone SE 2020, `292–360 px` sur grands écrans, `object-position: center 22%`, fondu `88 % → 100 %`) afin d’afficher **à la fois** une marge noire confortable au-dessus de la tête **et** les mains/doigts joints en prière parfaitement visibles.
- **Heuristique WebKit iOS 26 maximale en mode PWA** : `#ios-status-shield` étendu à `calc(env(safe-area-inset-top, 0px) + 14px)` (pénétrant de `14 px` dans le viewport sous la barre d’état) avec `z-index: 2147483647`, et retrait de `overflow-x: clip` sur `html`/`body` (déplacé sur `.app-shell`) pour préserver le scroller racine natif.
- Service Worker `ma-priere-v22-4` et Worker API `22.4.0`.

## V22.3 (22.3.0) — 2026-12-26
- **Correctif exact WebKit iOS 26 (iPhone SE 2020 inclus)** : en mode PWA (`display-mode: standalone`), `#ios-status-shield` a désormais une hauteur minimale `max(env(safe-area-inset-top, 0px), 12px)` (> 10 px même quand `safe-area-inset-top = 0px` sur iPhone SE 2020), `z-index: 99999` et reste hit-testable (sans `pointer-events: none`), satisfaisant exactement la règle WebKit qui supprime le flou de bord supérieur sur toutes les pages.
- **Cadrage de La Vierge en prière** : `object-position: center 17%` avec hauteur équilibrée et fondu à `86 % → 100 %`, garantissant à la fois une marge noire intacte au-dessus de la tête (jamais coupée en haut) et le début des doigts joints nettement visible en bas.
- Service Worker `ma-priere-v22-3` et Worker API `22.3.0`.

## V22.2 (22.2.0) — 2026-12-26
- **Portrait de La Vierge en prière** : cadrage ajusté et dégradé décalé sous le début des doigts joints (`79 % → 100 %`) afin que le début des doigts reste parfaitement visible sur l’Accueil (iPhone SE 2020 et grands écrans, Clair & Sombre).
- **Suppression totale du flou / dégradé en haut de chaque page en mode PWA iOS 26** :
  - Passage de `apple-mobile-web-app-status-bar-style` de `black-translucent` (déprécié sur iOS 26 et responsable du voile flou progressif) à `default`.
  - Ajout d’un bouclier de bord supérieur fixe 100 % opaque (`#ios-status-shield`, zéro transparence, zéro `backdrop-filter`) synchronisé dynamiquement avec la teinte exacte de chaque écran (`#060709` Accueil, `#F3EDE1`/`#07090D` App, teintes Papier Jour/Bougie/Nuit).
  - Remplacement du dégradé semi-transparent flou sur `.ios-nav-bar`, `.view-navbar` et les en-têtes de sous-pages par un fond uni propre mettant en valeur les boutons Liquid Glass.
- Service Worker `ma-priere-v22-2` et Worker API `22.2.0`.

## V22.1 (22.1.0) — 2026-12-26
- **Correctif définitif barre floue haute iOS 26 / iPhone SE 2020** : passage dynamique de `html`/`body` et du fond fixe en noir profond `#060709` sur le haut de l’Accueil (`html.home-hero-top` + `theme-color`), supprimant tout voile flou crème/gris sur *La Vierge en prière* ; calibrage harmonieux sur écrans compacts (`375×667`).
- **Clarification totale Accueil / Carnet / Bibliothèque & égalité de tous les boutons** :
  - Suppression des gros boutons carrés dans **Carnet** et **Bibliothèque** : toutes les entrées sont désormais strictement à égalité en listes uniformes Liquid Glass.
  - Séparation limpide et sans doublon : **Carnet** = espace personnel (*Mes prières*, *Mes intentions*, *Mes neuvaines*, *Recueil des 239 prières*, *Mes marque-pages*) ; **Bibliothèque** = textes, offices, chants et guides de l’Église (*Liturgie & Chant* + *Écriture, Doctrine & Guides* dont *La prière & Méthode ARDOR*).
- **Retour direct depuis tout raccourci texte ou prière** : ouvrir directement un texte, un guide (ex. ARDOR), une prière du Recueil, un passage de la Bible/CEC/Somme/Imitation, un texte de *Tout le Missel* ou un chant depuis l’Accueil, la Recherche globale, les Marque-pages ou *Reprendre ma lecture*, puis cliquer **Retour** ramène désormais **directement à la page d’origine et à sa position de défilement**, sans repasser par les dossiers intermédiaires.
- **Chapelet épuré** : retrait du comptage des grains tout en conservant les mystères du jour (cycles 15 et 20), fruits, méditations, liens bibliques, prières FR/Bilingue/Latin et accès directs *Litanies de Lorette* & *Mes intentions*.
- Service Worker `ma-priere-v22-1` et Worker API `22.1.0`.

## V22 (22.0.0) — 2026-12-26
- **Architecture d’information universelle & Personnalisation poussée (`js/personalization.js`)** :
  - **6 profils de départ intelligents** dès la visite guidée ou dans *Personnaliser mon espace* (*Essentiel & Clarté*, *Messe & Chapelet*, *Vie liturgique & Prêtre*, *Étude & Bibliothèque*, *Chorale & Chant sacré*, *Tout afficher*) + mode **Confort & Clarté cognitive** (cibles tactiles `>= 44 px`, espacements apaisés).
  - Contrôle granulaire des raccourcis d’Accueil (0–6 sans doublon), de la barre basse (max 3 + Accueil) et des modules visibles, synchronisés dans le cloud D1 (`uiPrefs`) sans aucune perte pour les comptes V20/V21 existants ; accès universel en 1 geste à 100 % des outils via le tiroir **Tous les outils** et la **Recherche globale**.
- **Vrai Design System Apple Liquid Glass iOS 27 & Correctif définitif PWA standalone** :
  - Suppression totale de la bande grise en haut sous la barre d’état iPhone en mode PWA (`viewport-fit=cover`, `theme-color: #060709` synchronisé dynamiquement par vue, continuité noire parfaite sur *La Vierge en prière*).
  - Fin des halos flous baveux autour du bouton `+` et de la bulle active, fin du chevauchement des badges numériques, verre optique transparent à fin liseré spéculaire `1px` en Mode Clair et Mode Sombre.
- **Missel complet (niveau Barroux 1962 & Ordinaire 1970) & Interface physique « Vrai Missel Papier »** :
  - **Flux continu « Messe complète »** (`js/modules/missal-continuous.js`) : les Propres du jour sont automatiquement insérés aux emplacements liturgiques exacts de l’Ordinaire (1962 avec *Lavabo*, *Orate fratres*, Préface propre, *Sanctus*, *Communicantes* & *Hanc igitur* propres insérés en place, rubriques *Codex Rubricarum 1960* exactes et Messe des Défunts ; Forme ordinaire 1970 via `data/ordinaire/ordo-1970.json` avec exclusion stricte du Vendredi Saint et de la Procession des Rameaux).
  - **Interface « Vrai Missel Papier » anti-lumière bleue** (`js/modules/missal-paper-mode.js`) : 3 ambiances physiques (*Papier Jour*, *Papier Bougie / Église*, *Papier Nuit*), rubriques carmin unifiées, commentaires repliables, mode *Recueillement* immersif, isolation complète des jetons CSS (contraste AA+ garanti même en croisement *App Sombre × Papier Jour* ou *App Claire × Papier Nuit*), et confort Papier optionnel sur Bréviaire, Bible et Imitation.
  - Assainissement intégral des données Missel FR/EN/ES (0 macro Divinum Officium brute, 0 commémoration anglaise résiduelle dans les calendriers 1962 FR, *Adoro te*/*En ego*/*Veni Creator*/*Regina Caeli*/*Stabat Mater* complets).
- **Partitions Grégoriennes (*Chant Tools*) & Polyphoniques Professionnelles (`js/modules/chant-audio-svg.js`, `js/modules/chants.js`)** :
  - Correction d’un défaut majeur de hauteur V21 sur 100 % des 849 chants grégoriens (`clefStep = clefLine * 2 + 1` aligné norme Gregorio) ; gravure SVG Solesmes complète (4 lignes, clés c1–c4/f3–f4 y compris changements de clé inline `(z0::c3)` et custodes convertis, quilisma, oriscus, liquescents, ictus, épisème, punctum mora, virgula) ; ajout des **10 tons psalmodiques romains** (`data/chants/gregorian/psalm-tones.json`).
  - Graveur polyphonique d’édition (orthographe enharmonique mineure exacte, crochets choraux courbés, numéros de mesure, ligatures par temps, silences vectoriels, liaisons courbes inter-mesures, dégagement dynamique des paroles basses, mélismes `___`) + **transposition ±6 demi-tons**, **diapason A4** (415/432/440/442 Hz), **boucle A–B par mesures** et **export WAV 16 bits stéréo** compatible écran éteint.
- **Complétude 100 % des modules transverses & Durcissement Sécurité / Performance** :
  - **Bréviaire** (*Te Deum* exact, antienne *Salva nos* au tutoiement, calcul calendaire exact des antiennes mariales, double numérotation Vulgate/hébraïque), **Chapelet interactif** (5 dizaines × 12 grains, haptique, FR/Bilingue/Latin, Oraison finale, ponts Litanies/Intentions), **Bible** (actions au verset, Psaumes doubles), **CEC** (liens croisés `§ NNN` sans faux positifs `CIC`), **Somme** (sauts Objection ↔ Réponse), **Imitation** (chapitre au hasard), **ARDOR** (minuteur 1-clic + résolution au Carnet), **8 modèles de neuvaines trilingues**, **Intentions exaucées**, **Marque-pages filtrables**.
  - Purge complète des 8 clés privées multi-comptes à la déconnexion, budget initial Accueil `< 1,2 Mo` (LCP ~128 ms, CLS `0`), Service Worker **`ma-priere-v22-0`**, Worker API **`22.0.0`**, 454 clés i18n FR/EN/ES à parité 100 %.

## V21 (21.0.0) — 2026-12-22
- **Refonte iOS 27 — Verre Spatial Minimal (1A · 2C · 3B · 4B) & allègement** :
  - **Accueil** : carte du jour bleu marial haute lisibilité (clair & sombre), image de la Sainte Vierge recadrée jusqu'au bas des doigts avec dégradé doux, recherche globale accessible par la loupe flottante, barre de navigation simplifiée (`Accueil`, `Carnet`, `Chapelet`, `Biblio.`).
  - **Mes prières, Bibliothèque & Réglages** : grille Bento épurée (`Mes prières`), double couverture façon Apple Music (`Bibliothèque`), paramètres réorganisés façon iOS 27 avec recherche instantanée, tiroir de réglages avancés et icône soleil plein sur *Affichage & Lecture*.
  - **Performance & propreté interne** : cache borné LRU (`BoundedMap`) et déduplication des chargements JSON (`js/modules/cache-utils.js`), icônes vectorielles unifiées (`js/modules/app-icons.js`), police *Great Vibes* non chargée tant qu'inutile.
- **Missel complet de 1962 inspiré du Barroux (71 textes + Propre de l'année)** :
  - Enrichissement complet des sacrements (dont **Extrême-Onction & Recommandation de l'âme** intégrale en 8 sections, Baptême, Confirmation, Eucharistie/Viatique, Pénitence, Ordre, Mariage, Obsèques, Relevailles & Fiançailles), ordinaire/vêtements sacrés/prières léonines, Requiem complet, dévotions et bénédictions issues du *Rituale Romanum* 1925, *Pontificale Romanum* 1892 et sources MIT vérifiées (FR / EN / ES).
  - Ajout de la tuile **Propre de l'année & Semaine Sainte (1962)** ouvrant directement n'importe quel jour du calendrier.
- **Prière guidée méthode ARDOR** : ajout de la demande de pardon et des étapes complètes dans le compagnon de méditation (FR / EN / ES).
- **Correctifs multi-appareils (zéro chevauchement de 320×568 à 1920×1080)** :
  - En-têtes des Paramètres et de toutes les modales passés en `flex` strict avec troncature propre (`Installer, Partager & Visite guidée`, `Nouvelle neuvaine / Enregistrer`, `Copia de seguridad y Exportación`).
  - Boutons retour circulaires symétriques `<` sur mobiles étroits (Paramètres & lecture de prière), barre d'options de lecture `A-`/`A+` repliable, contrôle de tempo adapté à `320 px`, onglet `Chapelet` complet en `320 px`.
  - Réparation des métadonnées de recherche EN/ES (chapitres de l'*Imitation* et questions de la *Somme*), traduction du sélecteur `Lectures ou Missel complet`, garde permanente dans `audit-i18n.mjs`, Service Worker `ma-priere-v21-3`.

## V18 (18.0.0) — 2026-12-10
- **Catalogue polyphonique sacré dédoublonné, complété, vérifié à 100 % et réorganisé** :
  - **5 256 œuvres polyphoniques uniques vérifiées** couvrant **943 compositeurs canoniques**, **266 cycles multi-mouvements** et **340 packs** lazy-loading (`0` doublon exact, transposé ou mélodique/harmonique ; `0` défaut sur 100 % des notes, mesures, paroles et encodages).
  - Restauration de **290 attributions Renaissance** authentiques (Victoria dont *O magnum mysterium*, Lassus, Palestrina, Guerrero, Sermisy, Morales, Gombert…), désambiguïsation de Melchior / César / J.W. Franck, récupération de chefs-d’œuvre sacrés à 2 voix (*Sanctus* du *Requiem* de Fauré, *Panis Angelicus* de César Franck, *Geistliches Lied* de Brahms), unification des grands cycles (*Requiem* de Mozart & Fauré, messes de Palestrina & Victoria).
  - **Nouveau classement à 4 vues** : *Collections*, *Compositeurs*, *Temps liturgique*, *Messes & Cycles*, avec recherche instantanée anti-rebond et filtres qui ne se referment plus ni ne font sauter le défilement.
- **Épinglage « Mon répertoire actuel »** :
  - Section dédiée en tête de *Chants sacrés* pour retrouver en un geste ses polyphonies et chants grégoriens en répétition, avec bouton d’épinglage sur chaque carte et sur la partition ouverte, synchronisé localement et dans le cloud (FR / EN / ES).
- **Refonte complète du lecteur de partitions et du moteur audio (12 correctifs majeurs)** :
  - **Gravure SVG haute fidélité** : clés vectorielles (Sol, Sol octavié, Fa — zéro glyphe manquant), armures dièses/bémols, signatures rythmiques, orthographe des bémols corrigée sur près de 500 000 notes, altérations par mesure avec bécarres, liaisons inter-mesures, notes pointées, doubles croches, anti-collision des paroles, alignement mathématique exact barres/notes/curseur, et hydratation paresseuse `IntersectionObserver` sans gel même sur des œuvres de 100 à 500 mesures.
  - **Moteur Web Audio irréprochable** : élimination des pops/clics initiaux, compatibilité stricte iOS Safari (reprise audio synchrone dans le geste utilisateur, zéro `InvalidStateError` sur arrêt/boucle), changement de tempo en direct sans couper les notes tenues, réverbération cathédrale préservée en fin de pièce, transposition uniforme du grégorien et prise en charge des custodes GABC.
  - **Ergonomie mobile** : dock de lecture sur 2 lignes sous `480 px` (barre de progression tactile pleine largeur), mixeur SATB scrollable pour 7 à 12+ voix, suivi automatique respectueux avec pilule « Suivre la lecture ».
- **Fluidité, gestes de swipe, sécurité et recherche globale** :
  - Gestes de swipe-to-reveal durcis (verrouillage d’axe strict, préservation du bord gauche iOS, vélocité, `touchcancel`, suppression des clics fantômes), bulle Liquid Glass sans bascule accidentelle sur `pointercancel`, fin des appels `history.replaceState` dans `scroll` (limite Safari), pile d’historique cohérente sur tous les boutons Retour et `popNavSeq` anti-race sur double swipe rapide, dé-imbrication des `backdrop-filter` pour un défilement 60/120 fps.
  - Sécurité & fiabilité : route `/api/unsubscribe` corrigée (CORS RFC 8058), vérification cryptographique locale JWKS RS256 pour Google OAuth, envois groupés Resend `/emails/batch`, protection anti-bombe de décompression sur les liens de prières partagés, recherche globale sans troncature prématurée sur les 5 256 polyphonies / CEC / Bible, isolation complète des données locales à la déconnexion, sync Neuvaines LWW sans résurrection de jours décochés, marque-pages scopés dans *La prière*, et export PDF renforcé.

## V17 (17.0.1) — 2026-12-08
- Refonte audio chaleureuse (orgue / chœur / piano feutré) avec limiteur master, réglage fin du tempo en BPM, partage direct de partitions (`?chant=...`), Paramètres façon Réglages iPhone (FR/EN/ES), authentification universelle + espace Admin sécurisé (`/admin/`) compatible Safari.

## V16 (16.0.0) — 2026-12-06
- **Audit intégral & stabilisation à 100 % (Phase 3)** :
  - **Répertoire polyphonique sacré (5 376 œuvres vérifiées, 879 compositeurs, 341 packs lazy-loading, 269 œuvres multi-mouvements / 1 116 mouvements)** : suppression de 100 % des chevauchements de notes intra-voix sur 4,54 M de notes, suppression de 100 % des tirets orphelins, consolidation des 54 compositeurs indexés sous des années, désambiguïsation des messes anonymes CRIM, rejet des fichiers PDMX incomplets ou hors tessiture vocale.
  - **Bréviaire (tutoiement des Offices des Heures)** : correction complète des accords verbaux (`vous êtes` → `tu es`, `vous faites` → `tu fais`, `vous dites` → `tu dis`), découpage par phrase des psaumes pour conserver les exhortations aux peuples sans manquer les adresses à Dieu, prise en charge des interrogations divines (`-Vous` → `-tu`), protection des leçons patristiques de Matines et des capitules apostoliques.
  - **Lecteur audio** : courbe de volume perceptuelle en dB vérifiée mathématiquement et sur PCM WAV réel (`+12,00 dB` par palier de 25 %, sans saturation ni fuite de nœuds `<audio>`), boucle A–B précise sur bornes de mesures.
  - **Interface Liquid Glass & Mode sombre** : définition de toutes les variables CSS, icône calendrier `<input type="date">` parfaitement lisible en mode sombre (`color-scheme`), harmonisation Liquid Glass de tous les boutons de la barre de lecture des chants, ajustement de la respiration verticale sur l’accueil desktop (1440×900).
  - **Qualité & Accessibilité** : 0 erreur console/page/réseau, 0 débordement horizontal et 0 violation `axe-core` WCAG AA sur les 48 vues (Desktop/Mobile × Clair/Sombre).
- **Contre-audit « Zéro confiance » & optimisation d’espace et d’organisation (Phase 4)** :
  - **Zéro flash blanc en mode sombre (FOUC)** : initialisation synchrone `js/theme-init.js` (100 % CSP `'self'`, précaché dans `sw.js` `ma-priere-v16-1`) appliquant `data-theme="dark"` et `theme-color` avant le tout premier rendu.
  - **Organisation & gain d’espace sur tout le site** : rubans horizontaux fluides sur 1 seule ligne pour les filtres de polyphonies (-70 % de hauteur) et les Heures canoniales du Bréviaire (avec centrage auto sur l’heure active), mixeur polyphonique compact 2 colonnes + bouton Réduire/Afficher rendant la partition immédiatement visible au-dessus de la ligne de flottaison même sur 8 voix, accueil mobile rééquilibré affichant 4 tuiles au-dessus de la barre flottante, en-têtes de Bibliothèque plus sobres, placeholders mobiles jamais tronqués, bouton `< Prières` jamais tronqué sur mobile, et 0 cible tactile `< 30 px` sur 17/17 vues.
  - **Correctifs issus des tests hostiles / chaos** : suppression du conflit où la visite guidée bloquait une prière partagée (`?share=...`) pour un nouvel utilisateur, garde défensive pour les prières sans champ `type`, mise à jour complète des 235 prières de saints dans le compagnon de méditation, ajout du style `.shortcut-icon-navy` pour l’icône `Carnet` dans les réglages, libellé de retour fidèle (`Sommaire`) dans l’Imitation, et carte « Prière associée · Choisir › » directement cliquable dans les neuvaines.
  - **Finitions finales UX V16 (`ma-priere-v16-2`)** : suppression du chevauchement du bouton « Personnaliser l’accueil et la barre du bas », vrai retour par balayage (`popstate`) pas à pas avec restauration exacte de la hauteur de défilement (`scrollY`) sur toutes les vues et sous-vues, système complet de **Marque-pages** posables n’importe où dans les lectures (à la position courante ou en touchant un verset/paragraphe précis, avec ruban visible dans le texte et accès rapide dans la Bibliothèque), et nouvelle icône moderne en onde vocale pour la section *Chants sacrés*.

## V14 (14.0.0) — 2026-12-06
- **Complétion exhaustive du répertoire polyphonique sacré (Phase 2)** : passage au chargement paresseux par packs JSON, indexation plein texte dans la recherche globale, sources musicologiques officielles vérifiées (PDMX, Tobi’s Notenarchiv, CRIM, Josquin Research Project, Chorale-Corpus/DCML, EPFL DCMLab, Measuring Polyphony).

## V13 (13.0.0) — 2026-12-06
- **Refonte complète UI/UX Liquid Glass, recherche plein texte globale et 200 prières de saints (Phase 1)** : grille d’accueil personnalisable bidirectionnellement avec la barre principale, mode sombre automatique temps réel, export PDF & partage direct de prières, mixeur voix par voix inline en dB, sommaire des mouvements et 235 prières au Recueil (au vouvoiement).
