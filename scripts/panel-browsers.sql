CREATE TABLE IF NOT EXISTS panel_browsers (
  owner TEXT NOT NULL,
  slot TEXT NOT NULL,
  credential TEXT NOT NULL,
  expires INTEGER NOT NULL,
  PRIMARY KEY(owner, slot)
);
