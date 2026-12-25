-- Anonymous usage logs and feedback. Safe to run again.
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts TEXT NOT NULL DEFAULT (datetime('now')),
  uid TEXT NOT NULL,
  kind TEXT NOT NULL,          -- search, error, live
  input TEXT,                  -- JSON: what the person searched for
  output TEXT,                 -- JSON: what the app showed
  error TEXT,
  ua TEXT
);
CREATE INDEX IF NOT EXISTS idx_events_uid_ts ON events (uid, ts);
CREATE INDEX IF NOT EXISTS idx_events_kind_ts ON events (kind, ts);

CREATE TABLE IF NOT EXISTS feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts TEXT NOT NULL DEFAULT (datetime('now')),
  uid TEXT NOT NULL,
  message TEXT NOT NULL,
  page_state TEXT,             -- JSON: the search on screen when they sent it
  recent TEXT,                 -- JSON: that person's last events (server and browser copies)
  ua TEXT
);

-- Pin boards. No sign-in: the code opens and edits a board, the share id opens it read-only.
-- Boards are deleted 7 days after their last change.
CREATE TABLE IF NOT EXISTS boards (
  code TEXT PRIMARY KEY,
  share TEXT NOT NULL UNIQUE,
  pins TEXT NOT NULL DEFAULT '[]',   -- JSON array of pinned trips
  created_at INTEGER NOT NULL,       -- ms since epoch
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_boards_updated ON boards (updated_at);

-- Rate limits: a hash of (action, IP, day) per time window. No raw IPs are kept.
CREATE TABLE IF NOT EXISTS hits (
  k TEXT NOT NULL,
  win INTEGER NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (k, win)
);
CREATE INDEX IF NOT EXISTS idx_hits_win ON hits (win);
