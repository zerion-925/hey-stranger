ALTER TABLE accounts ADD COLUMN name TEXT;
ALTER TABLE connections ADD COLUMN share_name INTEGER NOT NULL DEFAULT 0;
ALTER TABLE codes ADD COLUMN share_name INTEGER NOT NULL DEFAULT 0;
CREATE TRIGGER reset_name AFTER UPDATE OF name ON accounts BEGIN
 UPDATE connections SET share_name=0,grant_id=lower(hex(randomblob(32))) WHERE account=NEW.id AND share_name=1;
END;
