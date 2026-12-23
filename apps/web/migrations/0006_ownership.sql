ALTER TABLE agents ADD COLUMN owner TEXT REFERENCES accounts(id) ON DELETE CASCADE;
ALTER TABLE agents ADD COLUMN claim_hash TEXT;
ALTER TABLE agents ADD COLUMN claim_expires INTEGER;
ALTER TABLE agents ADD COLUMN disabled INTEGER NOT NULL DEFAULT 0;
CREATE INDEX agents_owner ON agents(owner);
CREATE UNIQUE INDEX agent_claim ON agents(claim_hash);
CREATE TRIGGER agent_key_changed AFTER UPDATE OF fingerprint,disabled ON agents BEGIN
 UPDATE agent_apps SET grant_id=lower(hex(randomblob(32))) WHERE agent=NEW.id;
END;
