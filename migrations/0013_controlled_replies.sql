-- One automatic response per original outbound message; a failed or uncertain
-- attempt stays reserved until a human reconciles it with Zoho Sent.
CREATE TABLE IF NOT EXISTS reply_dispatches (
  inbound_id TEXT PRIMARY KEY,
  outbound_id TEXT NOT NULL UNIQUE,
  lead_id TEXT NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('claimed','sent','failed','unknown','held')),
  provider_message_id TEXT,
  error_code TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS reply_alternates (
  inbound_id TEXT NOT NULL,
  original_lead_id TEXT NOT NULL,
  email TEXT NOT NULL,
  source_type TEXT NOT NULL CHECK(source_type IN ('out_of_office','referral_to_colleague')),
  status TEXT NOT NULL DEFAULT 'needs_review' CHECK(status IN ('needs_review','dismissed')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY(inbound_id,email)
);
CREATE INDEX IF NOT EXISTS idx_reply_alternates_original ON reply_alternates(original_lead_id);
