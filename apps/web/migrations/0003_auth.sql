CREATE TABLE connections(
 account TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE,
 origin TEXT NOT NULL,
 subject TEXT NOT NULL UNIQUE,
 grant_id TEXT UNIQUE,
 PRIMARY KEY(account,origin)
);
CREATE TABLE codes(
 hash TEXT PRIMARY KEY NOT NULL,
 grant_id TEXT NOT NULL,
 session TEXT NOT NULL REFERENCES sessions ON DELETE CASCADE,
 subject TEXT NOT NULL REFERENCES connections(subject) ON DELETE CASCADE,
 redirect TEXT NOT NULL,
 challenge TEXT NOT NULL,
 expires INTEGER NOT NULL
);
CREATE INDEX codes_expiry ON codes(expires);
