-- The owner's state as JSON, split over rows (see src/d1-store.mjs).
CREATE TABLE aiac_state (
  part INTEGER PRIMARY KEY CHECK (part >= 0),
  payload TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
-- Held by the one request that is working on the state.
CREATE TABLE aiac_lock (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  holder TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
