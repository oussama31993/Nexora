CREATE TABLE `revoked_sessions` (
	`jti` varchar(64) NOT NULL,
	`expiresAt` timestamp NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `revoked_sessions_jti` PRIMARY KEY(`jti`)
);
--> statement-breakpoint
ALTER TABLE `local_credentials` ADD `passwordChangedAt` timestamp;--> statement-breakpoint
ALTER TABLE `sales` ADD CONSTRAINT `sales_org_invoice_unique` UNIQUE(`organizationId`,`invoiceNumber`);--> statement-breakpoint
CREATE INDEX `revoked_sessions_expires_idx` ON `revoked_sessions` (`expiresAt`);--> statement-breakpoint
ALTER TABLE `customers` ADD CONSTRAINT `customers_organizationId_organizations_id_fk` FOREIGN KEY (`organizationId`) REFERENCES `organizations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `expenses` ADD CONSTRAINT `expenses_organizationId_organizations_id_fk` FOREIGN KEY (`organizationId`) REFERENCES `organizations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `memberships` ADD CONSTRAINT `memberships_organizationId_organizations_id_fk` FOREIGN KEY (`organizationId`) REFERENCES `organizations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `memberships` ADD CONSTRAINT `memberships_userOpenId_users_openId_fk` FOREIGN KEY (`userOpenId`) REFERENCES `users`(`openId`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `products` ADD CONSTRAINT `products_organizationId_organizations_id_fk` FOREIGN KEY (`organizationId`) REFERENCES `organizations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `sale_items` ADD CONSTRAINT `sale_items_saleId_sales_id_fk` FOREIGN KEY (`saleId`) REFERENCES `sales`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `sale_items` ADD CONSTRAINT `sale_items_productId_products_id_fk` FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `sales` ADD CONSTRAINT `sales_organizationId_organizations_id_fk` FOREIGN KEY (`organizationId`) REFERENCES `organizations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `sales` ADD CONSTRAINT `sales_customerId_customers_id_fk` FOREIGN KEY (`customerId`) REFERENCES `customers`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `stock_movements` ADD CONSTRAINT `stock_movements_organizationId_organizations_id_fk` FOREIGN KEY (`organizationId`) REFERENCES `organizations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `stock_movements` ADD CONSTRAINT `stock_movements_productId_products_id_fk` FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `clinic_consultations_org_patient_idx` ON `clinic_consultations` (`organizationId`,`patientId`);--> statement-breakpoint
CREATE INDEX `clinic_lab_requests_org_patient_idx` ON `clinic_lab_requests` (`organizationId`,`patientId`);--> statement-breakpoint
CREATE INDEX `clinic_rx_history_org_rx_idx` ON `clinic_prescription_history` (`organizationId`,`prescriptionId`);--> statement-breakpoint
CREATE INDEX `clinic_prescription_items_org_rx_idx` ON `clinic_prescription_items` (`organizationId`,`prescriptionId`);--> statement-breakpoint
CREATE INDEX `clinic_prescriptions_org_patient_idx` ON `clinic_prescriptions` (`organizationId`,`patientId`);--> statement-breakpoint
CREATE INDEX `customers_org_name_idx` ON `customers` (`organizationId`,`name`);--> statement-breakpoint
CREATE INDEX `expenses_org_created_idx` ON `expenses` (`organizationId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `lab_request_items_org_request_idx` ON `lab_request_items` (`organizationId`,`requestId`);--> statement-breakpoint
CREATE INDEX `lab_request_items_org_sample_idx` ON `lab_request_items` (`organizationId`,`sampleId`);--> statement-breakpoint
CREATE INDEX `memberships_user_idx` ON `memberships` (`userOpenId`);--> statement-breakpoint
CREATE INDEX `memberships_org_user_idx` ON `memberships` (`organizationId`,`userOpenId`);--> statement-breakpoint
CREATE INDEX `products_org_active_idx` ON `products` (`organizationId`,`active`);--> statement-breakpoint
CREATE INDEX `products_org_sku_idx` ON `products` (`organizationId`,`sku`);--> statement-breakpoint
CREATE INDEX `sale_items_sale_idx` ON `sale_items` (`saleId`);--> statement-breakpoint
CREATE INDEX `sale_items_product_idx` ON `sale_items` (`productId`);--> statement-breakpoint
CREATE INDEX `sales_org_created_idx` ON `sales` (`organizationId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `sales_customer_idx` ON `sales` (`customerId`);--> statement-breakpoint
CREATE INDEX `stock_movements_org_product_idx` ON `stock_movements` (`organizationId`,`productId`);