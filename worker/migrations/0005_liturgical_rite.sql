-- Préférence du rite liturgique (1962 = Forme extraordinaire, ordinary = Forme ordinaire / Temps ordinaire).
ALTER TABLE settings ADD COLUMN liturgical_rite TEXT NOT NULL DEFAULT '1962';
