CREATE TABLE push_devices (
  id TEXT PRIMARY KEY NOT NULL,
  endpoint TEXT NOT NULL UNIQUE,
  subscription TEXT NOT NULL,
  location TEXT NOT NULL,
  send_time TEXT NOT NULL,
  profile TEXT NOT NULL,
  enabled_at INTEGER NOT NULL,
  sent_day TEXT,
  last_test_at INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE INDEX push_devices_due ON push_devices (send_time, sent_day);
--> statement-breakpoint
CREATE TABLE push_notices (
  id TEXT PRIMARY KEY NOT NULL,
  payload TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX push_notices_expiration ON push_notices (expires_at);
