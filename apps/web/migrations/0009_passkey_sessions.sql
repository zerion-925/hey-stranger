ALTER TABLE passkeys ADD COLUMN created INTEGER;
CREATE TABLE session_proofs(
 session TEXT PRIMARY KEY NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
 credential TEXT NOT NULL REFERENCES passkeys(id) ON DELETE CASCADE,
 verified INTEGER NOT NULL
);
CREATE INDEX proofs_credential ON session_proofs(credential);
