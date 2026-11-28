CREATE TABLE `clinic_lab_requests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int NOT NULL,
	`patientId` int NOT NULL,
	`practitioner` varchar(160),
	`analysisName` varchar(240) NOT NULL,
	`instructions` text,
	`status` enum('requested','sent','cancelled') NOT NULL DEFAULT 'requested',
	`createdBy` varchar(64) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `clinic_lab_requests_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `clinic_prescription_items` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int NOT NULL,
	`prescriptionId` int NOT NULL,
	`medicineCode` varchar(100),
	`medicineLabel` varchar(500) NOT NULL,
	`dosage` varchar(300),
	`route` varchar(120),
	`frequency` varchar(300),
	`duration` varchar(160),
	`instructions` text,
	CONSTRAINT `clinic_prescription_items_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `clinic_prescriptions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int NOT NULL,
	`patientId` int NOT NULL,
	`practitioner` varchar(160),
	`notes` text,
	`createdBy` varchar(64) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `clinic_prescriptions_id` PRIMARY KEY(`id`)
);
