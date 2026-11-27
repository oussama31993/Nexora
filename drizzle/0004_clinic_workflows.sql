CREATE TABLE `clinic_appointments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int NOT NULL,
	`patientId` int NOT NULL,
	`appointmentNumber` varchar(48) NOT NULL,
	`practitioner` varchar(160),
	`appointmentType` varchar(120) NOT NULL,
	`scheduledAt` timestamp NOT NULL,
	`status` enum('scheduled','confirmed','arrived','cancelled','completed') NOT NULL DEFAULT 'scheduled',
	`note` varchar(500),
	`createdBy` varchar(64) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `clinic_appointments_id` PRIMARY KEY(`id`),
	CONSTRAINT `clinic_appointments_org_number_unique` UNIQUE(`organizationId`,`appointmentNumber`)
);
--> statement-breakpoint
CREATE TABLE `clinic_consultations` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int NOT NULL,
	`patientId` int NOT NULL,
	`appointmentId` int,
	`practitioner` varchar(160),
	`consultationType` varchar(120) NOT NULL,
	`notes` text NOT NULL,
	`createdBy` varchar(64) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `clinic_consultations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `clinic_patients` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int NOT NULL,
	`patientNumber` varchar(40) NOT NULL,
	`fullName` varchar(160) NOT NULL,
	`phone` varchar(40),
	`birthDate` varchar(10),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `clinic_patients_id` PRIMARY KEY(`id`),
	CONSTRAINT `clinic_patients_org_number_unique` UNIQUE(`organizationId`,`patientNumber`)
);
