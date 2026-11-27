CREATE TABLE `local_credentials` (
	`userOpenId` varchar(64) NOT NULL,
	`emailNormalized` varchar(320) NOT NULL,
	`passwordHash` varchar(255) NOT NULL,
	`failedAttempts` int NOT NULL DEFAULT 0,
	`lockedUntil` timestamp,
	`mustChangePassword` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `local_credentials_userOpenId` PRIMARY KEY(`userOpenId`),
	CONSTRAINT `local_credentials_emailNormalized_unique` UNIQUE(`emailNormalized`)
);
--> statement-breakpoint
ALTER TABLE `local_credentials` ADD CONSTRAINT `local_credentials_userOpenId_users_openId_fk` FOREIGN KEY (`userOpenId`) REFERENCES `users`(`openId`) ON DELETE cascade ON UPDATE no action;