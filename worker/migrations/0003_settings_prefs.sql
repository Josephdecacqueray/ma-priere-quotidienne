-- Synchronisation des préférences chapelet (cycle traditionnel 15 / 20 mystères)
-- et mode d'affichage du Missel 1962 (français / bilingue / latin).

ALTER TABLE settings ADD COLUMN rosary_cycle TEXT NOT NULL DEFAULT 'trad';
ALTER TABLE settings ADD COLUMN missal_lang TEXT NOT NULL DEFAULT 'fr';
