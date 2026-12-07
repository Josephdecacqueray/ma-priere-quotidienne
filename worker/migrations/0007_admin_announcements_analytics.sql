-- Migration 0007 : Confirmation e-mail, Nouveautés, Boîte de réception Admin,
-- Statistiques anonymes RGPD & Diffusion d'e-mails avec désinscription 1-clic.

ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 1;
ALTER TABLE users ADD COLUMN email_verify_code_hash TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN email_verify_expires_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN marketing_opt_out INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN unsubscribe_token TEXT NOT NULL DEFAULT '';

ALTER TABLE feedback_messages ADD COLUMN admin_status TEXT NOT NULL DEFAULT 'unread';
ALTER TABLE feedback_messages ADD COLUMN admin_note TEXT NOT NULL DEFAULT '';
ALTER TABLE feedback_messages ADD COLUMN handled_at INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS announcements (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  version_label TEXT NOT NULL DEFAULT '',
  body_md TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  published_at INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  created_by TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_announcements_status_pub ON announcements(status, published_at DESC);

CREATE TABLE IF NOT EXISTS site_visits_daily (
  day_iso TEXT PRIMARY KEY,
  page_views INTEGER NOT NULL DEFAULT 0,
  unique_visitors INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS site_visitors_daily (
  day_iso TEXT NOT NULL,
  visitor_hash TEXT NOT NULL,
  visits_count INTEGER NOT NULL DEFAULT 1,
  first_seen_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  PRIMARY KEY (day_iso, visitor_hash)
);

CREATE TABLE IF NOT EXISTS email_broadcasts (
  id TEXT PRIMARY KEY,
  subject TEXT NOT NULL,
  body_text TEXT NOT NULL,
  recipient_count INTEGER NOT NULL DEFAULT 0,
  sent_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  is_test INTEGER NOT NULL DEFAULT 0,
  provider TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_broadcasts_created ON email_broadcasts(created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_unsub_token ON users(unsubscribe_token) WHERE unsubscribe_token != '';
CREATE INDEX IF NOT EXISTS idx_feedback_admin_status ON feedback_messages(admin_status, created_at DESC);
