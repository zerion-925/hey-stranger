CREATE TABLE delegations(
 agent TEXT NOT NULL REFERENCES agents ON DELETE CASCADE,
 origin TEXT NOT NULL,
 grant_id TEXT UNIQUE NOT NULL,
 expires INTEGER NOT NULL,
 PRIMARY KEY(agent,origin)
);
CREATE TRIGGER revoke_on_key_change AFTER UPDATE OF fingerprint,disabled ON agents BEGIN
 DELETE FROM delegations WHERE agent=NEW.id;
END;
CREATE TRIGGER revoke_on_disconnect AFTER UPDATE OF grant_id ON connections WHEN NEW.grant_id IS NULL BEGIN
 DELETE FROM delegations WHERE origin=NEW.origin AND agent IN (SELECT id FROM agents WHERE owner=NEW.account);
END;
CREATE VIEW active_delegations AS
 SELECT d.agent,d.origin,d.grant_id,d.expires,a.fingerprint,p.subject AS actor,'human:'||c.subject AS subject
 FROM delegations d
 JOIN agents a ON a.id=d.agent AND a.disabled=0
 JOIN agent_apps p ON p.agent=d.agent AND p.origin=d.origin
 JOIN connections c ON c.account=a.owner AND c.origin=d.origin AND c.grant_id IS NOT NULL
 WHERE d.expires>unixepoch();
