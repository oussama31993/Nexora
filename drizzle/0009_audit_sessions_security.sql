CREATE TABLE `revoked_sessions` (
  `jti` varchar(64) NOT NULL,
  `userOpenId` varchar(64) NOT NULL,
  `expiresAt` timestamp NOT NULL,
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`jti`),
  KEY `revoked_sessions_expires_idx` (`expiresAt`)
);
--> statement-breakpoint
ALTER TABLE `local_credentials` ADD `passwordChangedAt` timestamp NULL;
