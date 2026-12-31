-- The full office already stopped writing these two scratch tables.
-- SQLite validates a new CHECK against every existing row. Refuse either
-- nonempty table before removing anything, including a primary key alone.
ALTER TABLE bos_period ADD COLUMN retired INTEGER CHECK (0);
--> statement-breakpoint
ALTER TABLE bos_receipt ADD COLUMN retired INTEGER CHECK (0);
--> statement-breakpoint
DROP TABLE bos_receipt;
--> statement-breakpoint
DROP TABLE bos_period;
