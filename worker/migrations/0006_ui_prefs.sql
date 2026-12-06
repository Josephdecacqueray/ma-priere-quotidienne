-- Migration 0006 : Préférences d'interface personnalisables (barre principale ↔ accueil, tutoiement Offices)
ALTER TABLE settings ADD COLUMN ui_prefs_json TEXT NOT NULL DEFAULT '';
