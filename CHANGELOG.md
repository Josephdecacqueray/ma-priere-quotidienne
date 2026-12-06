# Changelog — Ma prière quotidienne

## V16 (16.0.0) — 2026-12-06
- **Audit intégral & stabilisation à 100 % (Phase 3)** :
  - **Répertoire polyphonique sacré (5 376 œuvres vérifiées, 879 compositeurs, 341 packs lazy-loading, 269 œuvres multi-mouvements / 1 116 mouvements)** : suppression de 100 % des chevauchements de notes intra-voix sur 4,54 M de notes, suppression de 100 % des tirets orphelins, consolidation des 54 compositeurs indexés sous des années, désambiguïsation des messes anonymes CRIM, rejet des fichiers PDMX incomplets ou hors tessiture vocale.
  - **Bréviaire (tutoiement des Offices des Heures)** : correction complète des accords verbaux (`vous êtes` → `tu es`, `vous faites` → `tu fais`, `vous dites` → `tu dis`), découpage par phrase des psaumes pour conserver les exhortations aux peuples sans manquer les adresses à Dieu, prise en charge des interrogations divines (`-Vous` → `-tu`), protection des leçons patristiques de Matines et des capitules apostoliques.
  - **Lecteur audio** : courbe de volume perceptuelle en dB vérifiée mathématiquement et sur PCM WAV réel (`+12,00 dB` par palier de 25 %, sans saturation ni fuite de nœuds `<audio>`), boucle A–B précise sur bornes de mesures.
  - **Interface Liquid Glass & Mode sombre** : définition de toutes les variables CSS, icône calendrier `<input type="date">` parfaitement lisible en mode sombre (`color-scheme`), harmonisation Liquid Glass de tous les boutons de la barre de lecture des chants, ajustement de la respiration verticale sur l’accueil desktop (1440×900).
  - **Qualité & Accessibilité** : 0 erreur console/page/réseau, 0 débordement horizontal et 0 violation `axe-core` WCAG AA sur les 48 vues (Desktop/Mobile × Clair/Sombre).

## V14 (14.0.0) — 2026-12-06
- **Complétion exhaustive du répertoire polyphonique sacré (Phase 2)** : passage au chargement paresseux par packs JSON, indexation plein texte dans la recherche globale, sources musicologiques officielles vérifiées (PDMX, Tobi’s Notenarchiv, CRIM, Josquin Research Project, Chorale-Corpus/DCML, EPFL DCMLab, Measuring Polyphony).

## V13 (13.0.0) — 2026-12-06
- **Refonte complète UI/UX Liquid Glass, recherche plein texte globale et 200 prières de saints (Phase 1)** : grille d’accueil personnalisable bidirectionnellement avec la barre principale, mode sombre automatique temps réel, export PDF & partage direct de prières, mixeur voix par voix inline en dB, sommaire des mouvements et 235 prières au Recueil (au vouvoiement).
