CREATE TABLE IF NOT EXISTS panel_visits (
  owner TEXT NOT NULL,
  credential TEXT NOT NULL,
  ticket TEXT NOT NULL DEFAULT '',
  approved INTEGER NOT NULL DEFAULT 0,
  expires INTEGER NOT NULL,
  PRIMARY KEY(owner,credential),
  UNIQUE(owner,ticket)
);
