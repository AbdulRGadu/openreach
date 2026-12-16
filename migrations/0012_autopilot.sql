-- Legacy campaign flags never grant permission to send.
CREATE TABLE IF NOT EXISTS autopilot (
  id INTEGER PRIMARY KEY CHECK(id=1),
  campaign_id TEXT NOT NULL REFERENCES campaigns(id),
  revision TEXT NOT NULL, mode TEXT NOT NULL CHECK(mode IN ('off','review','live')),
  keywords TEXT NOT NULL, country TEXT NOT NULL, threshold INTEGER NOT NULL,
  cursor INTEGER NOT NULL DEFAULT 0, lock_until INTEGER NOT NULL DEFAULT 0,
  last_run TEXT, result TEXT, updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS automatic_outreach (
  message_id TEXT PRIMARY KEY REFERENCES messages(id),
  revision TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  domain TEXT UNIQUE NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_messages_sent ON messages(sent_at);
CREATE INDEX IF NOT EXISTS idx_leads_domain ON leads(domain);
