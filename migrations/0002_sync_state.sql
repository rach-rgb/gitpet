-- Order of sync attempts (oldest first). 0 = never attempted.
ALTER TABLE users ADD COLUMN last_sync_attempt_at INTEGER NOT NULL DEFAULT 0;
-- Last successful sync of this pet. NULL = first sync, no decay.
ALTER TABLE pets ADD COLUMN last_synced_at INTEGER;
