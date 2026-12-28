-- Migration 0009 (strictement additive) — Alertes techniques anonymes côté client
-- Zéro donnée personnelle (aucun e-mail, texte de prière, jeton ou IP brute).

CREATE TABLE IF NOT EXISTS client_errors (
  fingerprint TEXT PRIMARY KEY,
  app_version TEXT NOT NULL DEFAULT '',
  scope TEXT NOT NULL,
  message TEXT NOT NULL,
  view_name TEXT NOT NULL DEFAULT '',
  ua_family TEXT NOT NULL DEFAULT '',
  occurrences INTEGER NOT NULL DEFAULT 1,
  first_seen_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_client_errors_last_seen
  ON client_errors(last_seen_at DESC);
