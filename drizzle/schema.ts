import { boolean, decimal, index, int, mediumtext, mysqlEnum, mysqlTable, text, timestamp, uniqueIndex, varchar } from "drizzle-orm/mysql-core";

export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export const localCredentials = mysqlTable("local_credentials", {
  userOpenId: varchar("userOpenId", { length: 64 }).primaryKey().references(() => users.openId, { onDelete: "cascade" }),
  emailNormalized: varchar("emailNormalized", { length: 320 }).notNull().unique(),
  passwordHash: varchar("passwordHash", { length: 255 }).notNull(),
  failedAttempts: int("failedAttempts").default(0).notNull(),
  lockedUntil: timestamp("lockedUntil"),
  mustChangePassword: boolean("mustChangePassword").default(true).notNull(),
  passwordChangedAt: timestamp("passwordChangedAt"),
  sessionVersion: int("sessionVersion").default(0).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export const platformSettings = mysqlTable("platform_settings", {
  key: varchar("key", { length: 64 }).primaryKey(),
  value: varchar("value", { length: 255 }).notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export const organizationLicenses = mysqlTable("organization_licenses", {
  organizationId: int("organizationId").primaryKey(),
  status: mysqlEnum("status", ["active", "suspended"]).default("active").notNull(),
  activatedAt: timestamp("activatedAt").defaultNow().notNull(),
  expiresAt: timestamp("expiresAt").notNull(),
  version: int("version").default(1).notNull(),
  grantedBy: varchar("grantedBy", { length: 64 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const revokedSessions = mysqlTable("revoked_sessions", {
  jti: varchar("jti", { length: 64 }).primaryKey(),
  userOpenId: varchar("userOpenId", { length: 64 }).notNull(),
  expiresAt: timestamp("expiresAt").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [index("revoked_sessions_expires_idx").on(table.expiresAt)]);

export const organizations = mysqlTable("organizations", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 160 }).notNull(),
  activity: varchar("activity", { length: 80 }).default("Commerce").notNull(),
  phone: varchar("phone", { length: 40 }),
  address: text("address"),
  language: mysqlEnum("language", ["fr", "en", "ar"]).default("fr").notNull(),
  accentColor: varchar("accentColor", { length: 16 }).default("#087E78").notNull(),
  lowStockThreshold: int("lowStockThreshold").default(5).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const memberships = mysqlTable("memberships", {
  id: int("id").autoincrement().primaryKey(),
  organizationId: int("organizationId").notNull().references(() => organizations.id),
  userOpenId: varchar("userOpenId", { length: 64 }).notNull().references(() => users.openId),
  role: varchar("role", { length: 64 }).default("owner").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [
  index("memberships_user_idx").on(table.userOpenId),
  index("memberships_org_user_idx").on(table.organizationId, table.userOpenId),
]);

export const organizationRoles = mysqlTable("organization_roles", {
  id: int("id").autoincrement().primaryKey(),
  organizationId: int("organizationId").notNull(),
  roleKey: varchar("roleKey", { length: 64 }).notNull(),
  name: varchar("name", { length: 80 }).notNull(),
  permissions: mediumtext("permissions").notNull(),
  isSystem: boolean("isSystem").default(false).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => [
  uniqueIndex("org_roles_org_key_unique").on(table.organizationId, table.roleKey),
  uniqueIndex("org_roles_org_name_unique").on(table.organizationId, table.name),
]);

export const organizationCategories = mysqlTable("organization_categories", {
  id: int("id").autoincrement().primaryKey(),
  organizationId: int("organizationId").notNull(),
  name: varchar("name", { length: 100 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => [
  uniqueIndex("org_categories_org_name_unique").on(table.organizationId, table.name),
]);

export const customers = mysqlTable("customers", {
  id: int("id").autoincrement().primaryKey(),
  organizationId: int("organizationId").notNull().references(() => organizations.id),
  name: varchar("name", { length: 160 }).notNull(),
  phone: varchar("phone", { length: 40 }),
  email: varchar("email", { length: 320 }),
  address: text("address"),
  note: text("note"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => [
  index("customers_org_name_idx").on(table.organizationId, table.name),
]);

export const products = mysqlTable("products", {
  id: int("id").autoincrement().primaryKey(),
  organizationId: int("organizationId").notNull().references(() => organizations.id),
  name: varchar("name", { length: 180 }).notNull(),
  sku: varchar("sku", { length: 80 }),
  category: varchar("category", { length: 100 }),
  unit: varchar("unit", { length: 24 }).default("unité").notNull(),
  price: decimal("price", { precision: 13, scale: 2 }).default("0").notNull(),
  cost: decimal("cost", { precision: 13, scale: 2 }).default("0").notNull(),
  quantity: decimal("quantity", { precision: 13, scale: 3 }).default("0").notNull(),
  lowStockAt: decimal("lowStockAt", { precision: 13, scale: 3 }).default("5").notNull(),
  active: boolean("active").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => [
  index("products_org_active_idx").on(table.organizationId, table.active),
  index("products_org_sku_idx").on(table.organizationId, table.sku),
]);

export const stockMovements = mysqlTable("stock_movements", {
  id: int("id").autoincrement().primaryKey(),
  organizationId: int("organizationId").notNull().references(() => organizations.id),
  productId: int("productId").notNull().references(() => products.id),
  quantityDelta: decimal("quantityDelta", { precision: 13, scale: 3 }).notNull(),
  reason: varchar("reason", { length: 120 }).notNull(),
  createdBy: varchar("createdBy", { length: 64 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [
  index("stock_movements_org_product_idx").on(table.organizationId, table.productId),
]);

export const sales = mysqlTable("sales", {
  id: int("id").autoincrement().primaryKey(),
  organizationId: int("organizationId").notNull().references(() => organizations.id),
  customerId: int("customerId").references(() => customers.id),
  invoiceNumber: varchar("invoiceNumber", { length: 40 }).notNull(),
  total: decimal("total", { precision: 13, scale: 2 }).notNull(),
  paymentMethod: mysqlEnum("paymentMethod", ["cash", "card", "transfer", "credit"]).default("cash").notNull(),
  status: mysqlEnum("status", ["paid", "pending", "cancelled"]).default("paid").notNull(),
  createdBy: varchar("createdBy", { length: 64 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [
  uniqueIndex("sales_org_invoice_unique").on(table.organizationId, table.invoiceNumber),
  index("sales_org_created_idx").on(table.organizationId, table.createdAt),
  index("sales_customer_idx").on(table.customerId),
]);

export const saleItems = mysqlTable("sale_items", {
  id: int("id").autoincrement().primaryKey(),
  saleId: int("saleId").notNull().references(() => sales.id),
  productId: int("productId").notNull().references(() => products.id),
  productName: varchar("productName", { length: 180 }).notNull(),
  quantity: decimal("quantity", { precision: 13, scale: 3 }).notNull(),
  unitPrice: decimal("unitPrice", { precision: 13, scale: 2 }).notNull(),
  lineTotal: decimal("lineTotal", { precision: 13, scale: 2 }).notNull(),
}, table => [
  index("sale_items_sale_idx").on(table.saleId),
  index("sale_items_product_idx").on(table.productId),
]);

export const expenses = mysqlTable("expenses", {
  id: int("id").autoincrement().primaryKey(),
  organizationId: int("organizationId").notNull().references(() => organizations.id),
  title: varchar("title", { length: 180 }).notNull(),
  category: varchar("category", { length: 100 }).notNull(),
  amount: decimal("amount", { precision: 13, scale: 2 }).notNull(),
  paymentMethod: mysqlEnum("paymentMethod", ["cash", "card", "transfer"]).default("cash").notNull(),
  note: text("note"),
  createdBy: varchar("createdBy", { length: 64 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [
  index("expenses_org_created_idx").on(table.organizationId, table.createdAt),
]);

export const labPatients = mysqlTable("lab_patients", {
  id: int("id").autoincrement().primaryKey(),
  organizationId: int("organizationId").notNull(),
  patientNumber: varchar("patientNumber", { length: 40 }).notNull(),
  fullName: varchar("fullName", { length: 160 }).notNull(),
  phone: varchar("phone", { length: 40 }),
  birthDate: varchar("birthDate", { length: 10 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [uniqueIndex("lab_patients_org_number_unique").on(table.organizationId, table.patientNumber)]);

export const labTests = mysqlTable("lab_tests", {
  id: int("id").autoincrement().primaryKey(),
  organizationId: int("organizationId").notNull(),
  code: varchar("code", { length: 40 }).notNull(),
  name: varchar("name", { length: 160 }).notNull(),
  sampleType: varchar("sampleType", { length: 80 }).notNull(),
  unit: varchar("unit", { length: 40 }),
  referenceRange: varchar("referenceRange", { length: 160 }),
  price: decimal("price", { precision: 13, scale: 2 }).default("0").notNull(),
  active: boolean("active").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [uniqueIndex("lab_tests_org_code_unique").on(table.organizationId, table.code)]);

export const labRequests = mysqlTable("lab_requests", {
  id: int("id").autoincrement().primaryKey(),
  organizationId: int("organizationId").notNull(),
  patientId: int("patientId").notNull(),
  requestNumber: varchar("requestNumber", { length: 48 }).notNull(),
  prescriber: varchar("prescriber", { length: 160 }),
  priority: mysqlEnum("priority", ["routine", "urgent"]).default("routine").notNull(),
  status: mysqlEnum("status", ["open", "in_progress", "results_ready", "validated"]).default("open").notNull(),
  total: decimal("total", { precision: 13, scale: 2 }).notNull(),
  createdBy: varchar("createdBy", { length: 64 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [uniqueIndex("lab_requests_org_number_unique").on(table.organizationId, table.requestNumber)]);

export const labSamples = mysqlTable("lab_samples", {
  id: int("id").autoincrement().primaryKey(),
  organizationId: int("organizationId").notNull(),
  requestId: int("requestId").notNull(),
  sampleNumber: varchar("sampleNumber", { length: 48 }).notNull(),
  sampleType: varchar("sampleType", { length: 80 }).notNull(),
  status: mysqlEnum("status", ["pending", "received", "processing", "rejected", "complete"]).default("pending").notNull(),
  collectedAt: timestamp("collectedAt"),
  receivedAt: timestamp("receivedAt"),
  note: varchar("note", { length: 500 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [uniqueIndex("lab_samples_org_number_unique").on(table.organizationId, table.sampleNumber)]);

export const labRequestItems = mysqlTable("lab_request_items", {
  id: int("id").autoincrement().primaryKey(),
  organizationId: int("organizationId").notNull(),
  requestId: int("requestId").notNull(),
  sampleId: int("sampleId").notNull(),
  testId: int("testId").notNull(),
  analysisName: varchar("analysisName", { length: 160 }).notNull(),
  unit: varchar("unit", { length: 40 }),
  referenceRange: varchar("referenceRange", { length: 160 }),
  price: decimal("price", { precision: 13, scale: 2 }).notNull(),
  result: text("result"),
  enteredBy: varchar("enteredBy", { length: 64 }),
  status: mysqlEnum("status", ["pending", "entered", "validated"]).default("pending").notNull(),
  validatedBy: varchar("validatedBy", { length: 64 }),
  validatedAt: timestamp("validatedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [
  index("lab_request_items_org_request_idx").on(table.organizationId, table.requestId),
  index("lab_request_items_org_sample_idx").on(table.organizationId, table.sampleId),
]);

export const labPayments = mysqlTable("lab_payments", {
  id: int("id").autoincrement().primaryKey(),
  organizationId: int("organizationId").notNull(),
  requestId: int("requestId").notNull(),
  receiptNumber: varchar("receiptNumber", { length: 48 }).notNull(),
  amount: decimal("amount", { precision: 13, scale: 2 }).notNull(),
  balanceAfter: decimal("balanceAfter", { precision: 13, scale: 2 }).notNull(),
  paymentMethod: mysqlEnum("paymentMethod", ["cash", "card", "transfer"]).notNull(),
  createdBy: varchar("createdBy", { length: 64 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [uniqueIndex("lab_payments_org_number_unique").on(table.organizationId, table.receiptNumber)]);

export const clinicPatients = mysqlTable("clinic_patients", {
  id: int("id").autoincrement().primaryKey(),
  organizationId: int("organizationId").notNull(),
  patientNumber: varchar("patientNumber", { length: 40 }).notNull(),
  fullName: varchar("fullName", { length: 160 }).notNull(),
  phone: varchar("phone", { length: 40 }),
  birthDate: varchar("birthDate", { length: 10 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [uniqueIndex("clinic_patients_org_number_unique").on(table.organizationId, table.patientNumber)]);

export const clinicAppointments = mysqlTable("clinic_appointments", {
  id: int("id").autoincrement().primaryKey(),
  organizationId: int("organizationId").notNull(),
  patientId: int("patientId").notNull(),
  appointmentNumber: varchar("appointmentNumber", { length: 48 }).notNull(),
  practitioner: varchar("practitioner", { length: 160 }),
  appointmentType: varchar("appointmentType", { length: 120 }).notNull(),
  scheduledAt: timestamp("scheduledAt").notNull(),
  status: mysqlEnum("status", ["scheduled", "confirmed", "arrived", "cancelled", "completed"]).default("scheduled").notNull(),
  note: varchar("note", { length: 500 }),
  createdBy: varchar("createdBy", { length: 64 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [uniqueIndex("clinic_appointments_org_number_unique").on(table.organizationId, table.appointmentNumber)]);

export const clinicConsultations = mysqlTable("clinic_consultations", {
  id: int("id").autoincrement().primaryKey(),
  organizationId: int("organizationId").notNull(),
  patientId: int("patientId").notNull(),
  appointmentId: int("appointmentId"),
  practitioner: varchar("practitioner", { length: 160 }),
  consultationType: varchar("consultationType", { length: 120 }).notNull(),
  notes: text("notes").notNull(),
  createdBy: varchar("createdBy", { length: 64 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [
  index("clinic_consultations_org_patient_idx").on(table.organizationId, table.patientId),
]);

export const clinicPrescriptions = mysqlTable("clinic_prescriptions", {
  id: int("id").autoincrement().primaryKey(),
  organizationId: int("organizationId").notNull(),
  patientId: int("patientId").notNull(),
  practitioner: varchar("practitioner", { length: 160 }),
  notes: text("notes"),
  createdBy: varchar("createdBy", { length: 64 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedBy: varchar("updatedBy", { length: 64 }).notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
}, table => [
  index("clinic_prescriptions_org_patient_idx").on(table.organizationId, table.patientId),
]);

export const clinicPrescriptionItems = mysqlTable("clinic_prescription_items", {
  id: int("id").autoincrement().primaryKey(),
  organizationId: int("organizationId").notNull(),
  prescriptionId: int("prescriptionId").notNull(),
  medicineCode: varchar("medicineCode", { length: 100 }),
  medicineLabel: varchar("medicineLabel", { length: 500 }).notNull(),
  dosage: varchar("dosage", { length: 300 }),
  route: varchar("route", { length: 120 }),
  frequency: varchar("frequency", { length: 300 }),
  duration: varchar("duration", { length: 160 }),
  instructions: text("instructions"),
}, table => [
  index("clinic_prescription_items_org_rx_idx").on(table.organizationId, table.prescriptionId),
]);

export const clinicLabRequests = mysqlTable("clinic_lab_requests", {
  id: int("id").autoincrement().primaryKey(),
  organizationId: int("organizationId").notNull(),
  patientId: int("patientId").notNull(),
  practitioner: varchar("practitioner", { length: 160 }),
  analysisName: varchar("analysisName", { length: 240 }).notNull(),
  instructions: text("instructions"),
  status: mysqlEnum("status", ["requested", "sent", "cancelled"]).default("requested").notNull(),
  createdBy: varchar("createdBy", { length: 64 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [
  index("clinic_lab_requests_org_patient_idx").on(table.organizationId, table.patientId),
]);

export const clinicPrescriptionHistory = mysqlTable("clinic_prescription_history", {
  id: int("id").autoincrement().primaryKey(),
  organizationId: int("organizationId").notNull(),
  prescriptionId: int("prescriptionId").notNull(),
  changedBy: varchar("changedBy", { length: 64 }).notNull(),
  snapshot: mediumtext("snapshot").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [
  index("clinic_rx_history_org_rx_idx").on(table.organizationId, table.prescriptionId),
]);

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
export type Organization = typeof organizations.$inferSelect;
export type Customer = typeof customers.$inferSelect;
export type Product = typeof products.$inferSelect;
export type Sale = typeof sales.$inferSelect;
export type Expense = typeof expenses.$inferSelect;
