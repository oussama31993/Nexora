CREATE TABLE `clinic_prescription_history` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int NOT NULL,
	`prescriptionId` int NOT NULL,
	`changedBy` varchar(64) NOT NULL,
	`snapshot` text NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `clinic_prescription_history_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `clinic_prescriptions` ADD `updatedBy` varchar(64) NOT NULL;--> statement-breakpoint
ALTER TABLE `clinic_prescriptions` ADD `updatedAt` timestamp DEFAULT (now()) NOT NULL;