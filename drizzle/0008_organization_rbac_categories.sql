CREATE TABLE `organization_categories` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int NOT NULL,
	`name` varchar(100) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `organization_categories_id` PRIMARY KEY(`id`),
	CONSTRAINT `org_categories_org_name_unique` UNIQUE(`organizationId`,`name`)
);
--> statement-breakpoint
CREATE TABLE `organization_roles` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int NOT NULL,
	`roleKey` varchar(64) NOT NULL,
	`name` varchar(80) NOT NULL,
	`permissions` mediumtext NOT NULL,
	`isSystem` boolean NOT NULL DEFAULT false,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `organization_roles_id` PRIMARY KEY(`id`),
	CONSTRAINT `org_roles_org_key_unique` UNIQUE(`organizationId`,`roleKey`),
	CONSTRAINT `org_roles_org_name_unique` UNIQUE(`organizationId`,`name`)
);
--> statement-breakpoint
ALTER TABLE `memberships` MODIFY COLUMN `role` varchar(64) NOT NULL DEFAULT 'owner';
--> statement-breakpoint
INSERT IGNORE INTO `organization_roles` (`organizationId`, `roleKey`, `name`, `permissions`, `isSystem`)
SELECT `o`.`id`, `r`.`roleKey`, `r`.`name`, `r`.`permissions`, TRUE
FROM `organizations` AS `o`
CROSS JOIN (
	SELECT 'manager' AS `roleKey`, 'Responsable' AS `name`, '["dashboard:read","customers:read","customers:create","customers:update","products:read","products:readCost","products:create","products:update","sales:read","sales:create","expenses:read","expenses:create","team:read","settings:update","lab:access","lab:catalog:manage","lab:results:manage","lab:payments:create","clinic:access","clinic:consultations:manage","clinic:prescriptions:manage","clinic:history:read"]' AS `permissions`
	UNION ALL
	SELECT 'cashier', 'Caissier·ère', '["customers:read","customers:create","products:read","sales:read","sales:create","lab:access","lab:payments:create","clinic:access"]'
	UNION ALL
	SELECT 'viewer', 'Consultation', '["customers:read","products:read"]'
) AS `r`;
--> statement-breakpoint
INSERT IGNORE INTO `organization_categories` (`organizationId`, `name`)
SELECT DISTINCT `organizationId`, TRIM(`category`)
FROM `products`
WHERE `category` IS NOT NULL AND TRIM(`category`) <> '';
