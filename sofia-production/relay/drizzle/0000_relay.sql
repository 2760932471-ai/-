CREATE TABLE relay_sessions (
 id TEXT PRIMARY KEY, expires INTEGER NOT NULL, issued INTEGER NOT NULL,
 lease TEXT, stopped INTEGER NOT NULL DEFAULT 0, updates INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE INDEX relay_expiry ON relay_sessions(expires);
