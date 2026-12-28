CREATE TABLE `device_sync_inbox_part` (
	`messageId` text NOT NULL,
	`partIndex` integer NOT NULL,
	`data` text NOT NULL,
	`receivedAtMs` integer NOT NULL,
	PRIMARY KEY(`messageId`, `partIndex`)
);
