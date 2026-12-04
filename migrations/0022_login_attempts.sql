-- Migration 0022: sign-in lockout.
-- One row per User ID (lower case, as typed) with recent wrong passwords. Five in a row lock
-- that User ID for 15 minutes (see worker/auth.ts). A successful sign-in or an admin password
-- reset deletes the row. User IDs that do not exist are counted the same way, so the lockout
-- does not reveal which accounts exist.
CREATE TABLE IF NOT EXISTS login_attempts (
  username TEXT PRIMARY KEY,
  failures INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);
