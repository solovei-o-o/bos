CREATE TABLE bos_core (
  id INTEGER PRIMARY KEY CHECK(id=1), seq INTEGER NOT NULL,
  box TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE bos_change (
  seq INTEGER PRIMARY KEY,
  op TEXT NOT NULL UNIQUE,
  scope TEXT NOT NULL,
  box TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX bos_change_scope ON bos_change(scope, seq DESC);
--> statement-breakpoint
CREATE TABLE bos_item (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  scope TEXT NOT NULL,
  active INTEGER NOT NULL,
  seq INTEGER NOT NULL,
  box TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX bos_item_lookup ON bos_item(kind, scope, active DESC, seq DESC);
--> statement-breakpoint
CREATE INDEX bos_item_history ON bos_item(kind, seq DESC);
