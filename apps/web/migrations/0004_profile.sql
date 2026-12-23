ALTER TABLE accounts ADD COLUMN name TEXT;
ALTER TABLE accounts ADD COLUMN email TEXT;
CREATE TABLE verification(account TEXT PRIMARY KEY NOT NULL REFERENCES accounts ON DELETE CASCADE,email TEXT NOT NULL,hash TEXT NOT NULL,expires INTEGER NOT NULL);
ALTER TABLE connections ADD COLUMN share_name INTEGER NOT NULL DEFAULT 0;
ALTER TABLE connections ADD COLUMN share_email INTEGER NOT NULL DEFAULT 0;
ALTER TABLE codes ADD COLUMN share_name INTEGER NOT NULL DEFAULT 0;
ALTER TABLE codes ADD COLUMN share_email INTEGER NOT NULL DEFAULT 0;
CREATE TRIGGER reset_email AFTER UPDATE OF email ON accounts BEGIN
 UPDATE connections SET share_email=0,grant_id=lower(hex(randomblob(32))) WHERE account=NEW.id AND share_email=1;
END;
CREATE TRIGGER reset_name AFTER UPDATE OF name ON accounts BEGIN
 UPDATE connections SET share_name=0,grant_id=lower(hex(randomblob(32))) WHERE account=NEW.id AND share_name=1;
END;
