CREATE TABLE sf11_models (
 owner TEXT NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL,
 created INTEGER NOT NULL, sha TEXT NOT NULL, data TEXT NOT NULL,
 PRIMARY KEY(owner,id), UNIQUE(owner,name)
);
--> statement-breakpoint
CREATE INDEX sf11_models_by_time ON sf11_models(owner,created);
