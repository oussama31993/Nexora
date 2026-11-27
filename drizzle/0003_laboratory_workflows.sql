CREATE TABLE `lab_patients` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int NOT NULL,
	`patientNumber` varchar(40) NOT NULL,
	`fullName` varchar(160) NOT NULL,
	`phone` varchar(40),
	`birthDate` varchar(10),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `lab_patients_id` PRIMARY KEY(`id`),
	CONSTRAINT `lab_patients_org_number_unique` UNIQUE(`organizationId`,`patientNumber`)
);
--> statement-breakpoint
CREATE TABLE `lab_payments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int NOT NULL,
	`requestId` int NOT NULL,
	`receiptNumber` varchar(48) NOT NULL,
	`amount` decimal(13,2) NOT NULL,
	`balanceAfter` decimal(13,2) NOT NULL,
	`paymentMethod` enum('cash','card','transfer') NOT NULL,
	`createdBy` varchar(64) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `lab_payments_id` PRIMARY KEY(`id`),
	CONSTRAINT `lab_payments_org_number_unique` UNIQUE(`organizationId`,`receiptNumber`)
);
--> statement-breakpoint
CREATE TABLE `lab_request_items` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int NOT NULL,
	`requestId` int NOT NULL,
	`sampleId` int NOT NULL,
	`testId` int NOT NULL,
	`analysisName` varchar(160) NOT NULL,
	`unit` varchar(40),
	`referenceRange` varchar(160),
	`price` decimal(13,2) NOT NULL,
	`result` text,
	`enteredBy` varchar(64),
	`status` enum('pending','entered','validated') NOT NULL DEFAULT 'pending',
	`validatedBy` varchar(64),
	`validatedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `lab_request_items_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `lab_requests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int NOT NULL,
	`patientId` int NOT NULL,
	`requestNumber` varchar(48) NOT NULL,
	`prescriber` varchar(160),
	`priority` enum('routine','urgent') NOT NULL DEFAULT 'routine',
	`status` enum('open','in_progress','results_ready','validated') NOT NULL DEFAULT 'open',
	`total` decimal(13,2) NOT NULL,
	`createdBy` varchar(64) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `lab_requests_id` PRIMARY KEY(`id`),
	CONSTRAINT `lab_requests_org_number_unique` UNIQUE(`organizationId`,`requestNumber`)
);
--> statement-breakpoint
CREATE TABLE `lab_samples` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int NOT NULL,
	`requestId` int NOT NULL,
	`sampleNumber` varchar(48) NOT NULL,
	`sampleType` varchar(80) NOT NULL,
	`status` enum('pending','received','processing','rejected','complete') NOT NULL DEFAULT 'pending',
	`collectedAt` timestamp,
	`receivedAt` timestamp,
	`note` varchar(500),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `lab_samples_id` PRIMARY KEY(`id`),
	CONSTRAINT `lab_samples_org_number_unique` UNIQUE(`organizationId`,`sampleNumber`)
);
--> statement-breakpoint
CREATE TABLE `lab_tests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int NOT NULL,
	`code` varchar(40) NOT NULL,
	`name` varchar(160) NOT NULL,
	`sampleType` varchar(80) NOT NULL,
	`unit` varchar(40),
	`referenceRange` varchar(160),
	`price` decimal(13,2) NOT NULL DEFAULT '0',
	`active` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `lab_tests_id` PRIMARY KEY(`id`),
	CONSTRAINT `lab_tests_org_code_unique` UNIQUE(`organizationId`,`code`)
);
