-- D1 schema for "I'm interested" tags. Apply once:
--   npx wrangler d1 execute london-arts --remote --file=schema.sql
CREATE TABLE IF NOT EXISTS users (
  email TEXT PRIMARY KEY,
  name  TEXT NOT NULL      -- the username friends see; emails are never shown
);
CREATE TABLE IF NOT EXISTS interests (
  event_id   TEXT NOT NULL,
  date       TEXT NOT NULL,          -- YYYY-MM-DD the friend plans to go
  email      TEXT NOT NULL,
  title      TEXT,                   -- event title at the time, for reference
  created_at TEXT NOT NULL,
  PRIMARY KEY (event_id, date, email)
);
CREATE INDEX IF NOT EXISTS interests_date ON interests (date);
