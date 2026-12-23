CREATE TABLE accounts(id TEXT PRIMARY KEY NOT NULL);
CREATE TABLE passkeys(
 id TEXT PRIMARY KEY NOT NULL,
 account TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE,
 public_key TEXT NOT NULL,
 counter INTEGER NOT NULL,
 label TEXT NOT NULL DEFAULT 'Passkey'
);
CREATE INDEX passkeys_owner ON passkeys(account);
CREATE TABLE sessions(
 id TEXT PRIMARY KEY NOT NULL,
 account TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE,
 created INTEGER NOT NULL,
 expires INTEGER NOT NULL
);
CREATE INDEX sessions_owner ON sessions(account);
CREATE TABLE challenges(
 id TEXT PRIMARY KEY NOT NULL,
 purpose TEXT NOT NULL,
 challenge TEXT NOT NULL,
 account TEXT,
 expires INTEGER NOT NULL
);
