-- Préférences des modules activables/désactivables (Bréviaire, Bible, Somme, CEC, Chants, La prière).
ALTER TABLE settings ADD COLUMN enabled_modules_json TEXT NOT NULL DEFAULT '';
