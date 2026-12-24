-- Fresh accounts only. An existing account without a username blocks this migration.
ALTER TABLE accounts ADD COLUMN username TEXT NOT NULL;
CREATE UNIQUE INDEX accounts_username ON accounts(username);
ALTER TABLE challenges ADD COLUMN username TEXT;
