-- Migration 0023: server change log.
-- The Worker writes one row for every successful change made through the API (see
-- worker/changeLog.ts): who made it and when (from the session and the server clock), the method
-- and path, the request that made it, and the record as it was just before. Passwords, password
-- hashes and codes are removed first. No API route edits or deletes rows here.
CREATE TABLE IF NOT EXISTS change_log (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  user_id TEXT NOT NULL DEFAULT '',
  user_name TEXT NOT NULL DEFAULT '',
  method TEXT NOT NULL,
  path TEXT NOT NULL,
  status INTEGER NOT NULL,
  before_json TEXT NOT NULL DEFAULT '',
  request_json TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_change_log_created_at ON change_log (created_at DESC, id DESC);
