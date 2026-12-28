CREATE TABLE `device_sync_inbox_queue` (
	`seq` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`messageId` text NOT NULL,
	`payload` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `device_sync_inbox_queue_messageId_unique` ON `device_sync_inbox_queue` (`messageId`);--> statement-breakpoint
CREATE TABLE `device_sync_outbox` (
	`seq` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`receiverDeviceSyncId` text NOT NULL,
	`contents` text NOT NULL,
	`encryptionKey` text
);
--> statement-breakpoint
CREATE TABLE `device_sync_receiver` (
	`deviceSyncId` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`aesKey` text NOT NULL,
	`lastHeardFromAtMs` integer NOT NULL,
	`lastDriftCheckAtMs` integer
);
--> statement-breakpoint
CREATE TABLE `device_sync_record` (
	`type` text NOT NULL,
	`id` text NOT NULL,
	`changedAtMs` integer NOT NULL,
	`changedBy` text NOT NULL,
	PRIMARY KEY(`type`, `id`)
);
--> statement-breakpoint
CREATE TABLE `device_sync_removed_device` (
	`deviceSyncId` text PRIMARY KEY NOT NULL
);
--> statement-breakpoint
CREATE TABLE `device_sync` (
	`id` integer PRIMARY KEY NOT NULL,
	`deviceSyncId` text NOT NULL,
	`name` text NOT NULL,
	`secret` text NOT NULL,
	`decryptionKey` text NOT NULL,
	`pairingState` text,
	`activeSessionId` text,
	`leftSessionId` text,
	`feedAccountToDelete` text,
	CONSTRAINT "single_device_sync" CHECK(id = 0)
);
--> statement-breakpoint
CREATE TABLE `device_sync_unsent_record` (
	`receiverDeviceSyncId` text NOT NULL,
	`type` text NOT NULL,
	`id` text NOT NULL,
	`changedAtMs` integer NOT NULL,
	PRIMARY KEY(`receiverDeviceSyncId`, `type`, `id`),
	FOREIGN KEY (`receiverDeviceSyncId`) REFERENCES `device_sync_receiver`(`deviceSyncId`) ON UPDATE no action ON DELETE cascade
);
