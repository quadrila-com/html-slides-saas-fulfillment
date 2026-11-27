CREATE TABLE authors (tenant TEXT, oid TEXT, started INTEGER NOT NULL, PRIMARY KEY (tenant,oid));
CREATE TABLE flows (state TEXT PRIMARY KEY, data TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE sessions (hash TEXT PRIMARY KEY, tenant TEXT NOT NULL, oid TEXT NOT NULL, kind TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE subscriptions (id TEXT PRIMARY KEY, tenant TEXT NOT NULL, manager TEXT NOT NULL, status TEXT NOT NULL, quantity INTEGER NOT NULL, checked INTEGER NOT NULL, revision INTEGER NOT NULL DEFAULT 0);
CREATE TABLE seats (subscription TEXT REFERENCES subscriptions(id), oid TEXT NOT NULL, PRIMARY KEY(subscription,oid));
CREATE INDEX seat_authors ON seats(oid);
CREATE TABLE events (id TEXT PRIMARY KEY, subscription TEXT NOT NULL, action TEXT NOT NULL, received INTEGER NOT NULL);
CREATE INDEX due_subscriptions ON subscriptions(checked);
CREATE INDEX due_events ON events(received);
