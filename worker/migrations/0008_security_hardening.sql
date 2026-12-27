-- Migration 0008 : Durcissement sécurité, RGPD (consentement opt-in explicite,
-- tombstones comptes supprimés, registre suppressions sync), journal d'audit admin,
-- idempotence broadcasts, liaison Google sub & verrouillage découplé.
-- 100 % ADDITIVE et rétro-compatible avec les comptes existants en production.

ALTER TABLE users ADD COLUMN marketing_opt_in INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN marketing_consent_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN google_sub TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN last_reauth_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN last_failed_login_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN email_verify_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN unsubscribe_token_hash TEXT NOT NULL DEFAULT '';

ALTER TABLE sessions ADD COLUMN family_created_at INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS deleted_accounts_tombstones (
  user_id TEXT PRIMARY KEY,
  email_hash TEXT NOT NULL,
  deleted_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_deleted_tombstones_at ON deleted_accounts_tombstones(deleted_at DESC);

CREATE TABLE IF NOT EXISTS admin_audit_log (
  id TEXT PRIMARY KEY,
  admin_user_id TEXT NOT NULL,
  admin_email TEXT NOT NULL,
  action TEXT NOT NULL,
  target_id TEXT NOT NULL DEFAULT '',
  details_json TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_admin_audit_created ON admin_audit_log(created_at DESC);

CREATE TABLE IF NOT EXISTS broadcast_idempotency (
  idempotency_key TEXT PRIMARY KEY,
  broadcast_id TEXT NOT NULL,
  response_json TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bcast_idem_created ON broadcast_idempotency(created_at DESC);

CREATE TABLE IF NOT EXISTS sync_deleted_registry (
  user_id TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  deleted_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, entity_type, entity_id)
);
CREATE INDEX IF NOT EXISTS idx_sync_del_reg_user ON sync_deleted_registry(user_id, entity_type);

CREATE INDEX IF NOT EXISTS idx_users_google_sub ON users(google_sub) WHERE google_sub != '';
CREATE INDEX IF NOT EXISTS idx_users_unsub_hash ON users(unsubscribe_token_hash) WHERE unsubscribe_token_hash != '';
