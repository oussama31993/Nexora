import { and, desc, eq, gte, like, lt, lte, or, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import { randomBytes } from "node:crypto";
import { permissionKeys, roleLabels, rolePermissions, type Permission } from "@shared/rbac";
import {
  customers, expenses, localCredentials, memberships, organizationCategories, organizationRoles, organizations,
  products, revokedSessions, saleItems, sales, stockMovements,
  type InsertUser, users,
} from "../drizzle/schema";
import { ENV } from "./_core/env";
import { formatCents, formatMilli, formatInvoiceNumber, invoicePrefix, lineTotalCents, toCents, toMilli } from "./_core/money";
import { UserFacingError, isMissingTableError } from "./_core/userError";

let _db: ReturnType<typeof drizzle> | null = null;
const initialRoleKeys = ["manager", "cashier", "viewer"] as const;
const initialRoleRows = initialRoleKeys.map(roleKey => ({
  roleKey,
  name: roleLabels[roleKey],
  permissions: JSON.stringify(rolePermissions[roleKey]),
  isSystem: true,
}));

function parsePermissions(value: string | null | undefined): Permission[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((item): item is Permission =>
      typeof item === "string" && (permissionKeys as readonly string[]).includes(item),
    ) : [];
  } catch {
    return [];
  }
}

export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try { _db = drizzle(process.env.DATABASE_URL); }
    catch (error) { console.warn("[Database] Failed to connect:", error); _db = null; }
  }
  return _db;
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) throw new Error("User openId is required for upsert");
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const values: InsertUser = { openId: user.openId };
  const updateSet: Record<string, unknown> = {};
  for (const field of ["name", "email", "loginMethod"] as const) {
    if (user[field] !== undefined) { values[field] = user[field] ?? null; updateSet[field] = user[field] ?? null; }
  }
  if (user.lastSignedIn !== undefined) { values.lastSignedIn = user.lastSignedIn; updateSet.lastSignedIn = user.lastSignedIn; }
  if (user.role !== undefined) { values.role = user.role; updateSet.role = user.role; }
  else if (user.openId === ENV.ownerOpenId) { values.role = "admin"; updateSet.role = "admin"; }
  if (!values.lastSignedIn) values.lastSignedIn = new Date();
  if (Object.keys(updateSet).length === 0) updateSet.lastSignedIn = new Date();
  await db.insert(users).values(values).onDuplicateKeyUpdate({ set: updateSet });
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);
  return result[0];
}

export async function isLocalAuthAvailable() {
  const db = await getDb();
  if (!db) return false;
  try {
    await db.select({ userOpenId: localCredentials.userOpenId }).from(localCredentials).limit(1);
    return true;
  } catch {
    // Fail closed until migration 0002 exists or if the credential table cannot be read.
    return false;
  }
}

export async function getLocalCredentialByEmail(emailNormalized: string) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const rows = await db.select({ credential: localCredentials, user: users })
    .from(localCredentials).innerJoin(users, eq(localCredentials.userOpenId, users.openId))
    .where(eq(localCredentials.emailNormalized, emailNormalized)).limit(1);
  return rows[0];
}

export async function getLocalCredentialStatus(userOpenId: string) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const rows = await db.select({ mustChangePassword: localCredentials.mustChangePassword, passwordChangedAt: localCredentials.passwordChangedAt, sessionVersion: localCredentials.sessionVersion })
    .from(localCredentials).where(eq(localCredentials.userOpenId, userOpenId)).limit(1);
  return rows[0];
}

export async function recordLocalLoginFailure(userOpenId: string) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  await db.transaction(async tx => {
    const row = (await tx.select().from(localCredentials)
      .where(eq(localCredentials.userOpenId, userOpenId)).limit(1).for("update"))[0];
    if (!row || (row.lockedUntil && row.lockedUntil.getTime() > Date.now())) return;
    const failedAttempts = row.failedAttempts + 1;
    await tx.update(localCredentials).set({
      failedAttempts,
      lockedUntil: failedAttempts >= 8 ? new Date(Date.now() + 15 * 60_000) : null,
    }).where(eq(localCredentials.userOpenId, userOpenId));
  });
}

export async function recordLocalLoginSuccess(userOpenId: string) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  await db.transaction(async tx => {
    await tx.update(localCredentials).set({ failedAttempts: 0, lockedUntil: null })
      .where(eq(localCredentials.userOpenId, userOpenId));
    await tx.update(users).set({ lastSignedIn: new Date() }).where(eq(users.openId, userOpenId));
  });
  return getUserByOpenId(userOpenId);
}

export async function updateInitialLocalPassword(userOpenId: string, passwordHash: string): Promise<number | null> {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  return db.transaction(async tx => {
    const rows = await tx.select({ sessionVersion: localCredentials.sessionVersion }).from(localCredentials)
      .where(eq(localCredentials.userOpenId, userOpenId)).limit(1).for("update");
    if (!rows.length) return null;
    const sessionVersion = rows[0].sessionVersion + 1;
    await tx.update(localCredentials).set({
      passwordHash,
      mustChangePassword: false,
      failedAttempts: 0,
      lockedUntil: null,
      // Session versions, not second-resolution timestamps, invalidate parallel logins.
      passwordChangedAt: new Date(Math.floor(Date.now() / 1000) * 1000),
      sessionVersion,
    }).where(eq(localCredentials.userOpenId, userOpenId));
    return sessionVersion;
  });
}

export async function createLocalAccountForOrganization(
  actorOpenId: string,
  organizationId: number,
  input: { name: string; email: string; emailNormalized: string; passwordHash: string; role: string },
): Promise<"created" | "forbidden" | "organization_not_found" | "email_exists" | "invalid_role"> {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  return db.transaction(async tx => {
    const organization = await tx.select({ id: organizations.id }).from(organizations)
      .where(eq(organizations.id, organizationId)).for("update");
    if (!organization.length) return "organization_not_found";
    const owner = await tx.select({ id: memberships.id }).from(memberships)
      .where(and(eq(memberships.organizationId, organizationId), eq(memberships.userOpenId, actorOpenId), eq(memberships.role, "owner"))).limit(1).for("update");
    if (!owner.length) return "forbidden";
    const allowedRole = await tx.select({ id: organizationRoles.id }).from(organizationRoles)
      .where(and(eq(organizationRoles.organizationId, organizationId), eq(organizationRoles.roleKey, input.role))).limit(1);
    if (!allowedRole.length) return "invalid_role";

    const existingUser = await tx.select({ id: users.id }).from(users)
      .where(sql`lower(${users.email}) = ${input.emailNormalized}`).limit(1);
    const existingLocal = await tx.select({ userOpenId: localCredentials.userOpenId }).from(localCredentials)
      .where(eq(localCredentials.emailNormalized, input.emailNormalized)).limit(1);
    if (existingUser.length || existingLocal.length) return "email_exists";

    const openId = `local_${randomBytes(32).toString("base64url")}`;
    await tx.insert(users).values({ openId, name: input.name, email: input.email, loginMethod: "local", role: "user" });
    await tx.insert(localCredentials).values({
      userOpenId: openId,
      emailNormalized: input.emailNormalized,
      passwordHash: input.passwordHash,
      failedAttempts: 0,
      mustChangePassword: true,
    });
    await tx.insert(memberships).values({ organizationId, userOpenId: openId, role: input.role });
    return "created";
  });
}

export async function listOrganizations(userOpenId: string) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const rows = await db.select({ organization: organizations, role: memberships.role, storedPermissions: organizationRoles.permissions })
    .from(memberships).innerJoin(organizations, eq(memberships.organizationId, organizations.id))
    .leftJoin(organizationRoles, and(eq(organizationRoles.organizationId, memberships.organizationId), eq(organizationRoles.roleKey, memberships.role)))
    .where(eq(memberships.userOpenId, userOpenId)).orderBy(desc(organizations.createdAt));
  return rows.map(({ storedPermissions, ...row }) => ({
    ...row,
    permissions: row.role === "owner" ? rolePermissions.owner : parsePermissions(storedPermissions),
  }));
}

export async function createOrganization(userOpenId: string, name: string, activity: string) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  return db.transaction(async tx => {
    const inserted = await tx.insert(organizations).values({ name, activity });
    const organizationId = Number(inserted[0].insertId);
    await tx.insert(memberships).values({ organizationId, userOpenId, role: "owner" });
    await tx.insert(organizationRoles).values(initialRoleRows.map(role => ({ ...role, organizationId })));
    return (await tx.select().from(organizations).where(eq(organizations.id, organizationId)).limit(1))[0];
  });
}

export async function getOrganizationAccess(userOpenId: string, organizationId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const rows = await db.select({ organization: organizations, role: memberships.role, storedPermissions: organizationRoles.permissions })
    .from(memberships).innerJoin(organizations, eq(memberships.organizationId, organizations.id))
    .leftJoin(organizationRoles, and(eq(organizationRoles.organizationId, memberships.organizationId), eq(organizationRoles.roleKey, memberships.role)))
    .where(and(eq(memberships.userOpenId, userOpenId), eq(organizations.id, organizationId))).limit(1);
  const row = rows[0];
  if (!row) return null;
  return {
    organization: row.organization,
    role: row.role,
    permissions: row.role === "owner" ? rolePermissions.owner : parsePermissions(row.storedPermissions),
  };
}

export async function updateOrganization(organizationId: number, values: Partial<Pick<typeof organizations.$inferInsert, "name" | "activity" | "phone" | "address" | "language" | "accentColor" | "lowStockThreshold">>) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  await db.update(organizations).set(values).where(eq(organizations.id, organizationId));
  return (await db.select().from(organizations).where(eq(organizations.id, organizationId)).limit(1))[0];
}

export async function listCustomers(organizationId: number, search = "") {
  const db = await getDb(); if (!db) throw new Error("Database is not available");
  return db.select().from(customers).where(and(eq(customers.organizationId, organizationId), search ? or(like(customers.name, `%${search}%`), like(customers.phone, `%${search}%`), like(customers.email, `%${search}%`)) : undefined)).orderBy(desc(customers.createdAt)).limit(200);
}
export async function saveCustomer(organizationId: number, input: { id?: number; name: string; phone?: string; email?: string; address?: string; note?: string }) {
  const db = await getDb(); if (!db) throw new Error("Database is not available");
  const values = { name: input.name, phone: input.phone || null, email: input.email || null, address: input.address || null, note: input.note || null };
  if (input.id) {
    await db.update(customers).set(values).where(and(eq(customers.id, input.id), eq(customers.organizationId, organizationId)));
    return (await db.select().from(customers).where(and(eq(customers.id, input.id), eq(customers.organizationId, organizationId))).limit(1))[0];
  }
  const inserted = await db.insert(customers).values({ ...values, organizationId });
  return (await db.select().from(customers).where(eq(customers.id, Number(inserted[0].insertId))).limit(1))[0];
}

export async function listProducts(organizationId: number, search = "") {
  const db = await getDb(); if (!db) throw new Error("Database is not available");
  return db.select().from(products).where(and(eq(products.organizationId, organizationId), eq(products.active, true), search ? or(like(products.name, `%${search}%`), like(products.sku, `%${search}%`), like(products.category, `%${search}%`)) : undefined)).orderBy(desc(products.createdAt)).limit(300);
}
export async function saveProduct(organizationId: number, userOpenId: string, input: { id?: number; name: string; sku?: string; category?: string; unit: string; price: string; cost: string; quantity: string; lowStockAt: string }) {
  const db = await getDb(); if (!db) throw new Error("Database is not available");
  const categoryName = input.category?.trim() || undefined;
  if (categoryName) {
    const category = await db.select({ id: organizationCategories.id }).from(organizationCategories)
      .where(and(eq(organizationCategories.organizationId, organizationId), eq(organizationCategories.name, categoryName))).limit(1);
    if (!category.length) throw new Error("Cette catégorie n’existe pas dans cet établissement.");
  }
  const values = { name: input.name, sku: input.sku || null, category: categoryName || null, unit: input.unit, price: input.price, cost: input.cost, lowStockAt: input.lowStockAt };
  if (input.id) {
    const current = (await db.select().from(products).where(and(eq(products.id, input.id), eq(products.organizationId, organizationId))).limit(1))[0];
    if (!current) return undefined;
    const nextQuantity = Number(input.quantity);
    const delta = nextQuantity - Number(current.quantity);
    await db.transaction(async tx => {
      await tx.update(products).set({ ...values, quantity: input.quantity }).where(and(eq(products.id, input.id!), eq(products.organizationId, organizationId)));
      if (Math.abs(delta) > 0.00001) await tx.insert(stockMovements).values({ organizationId, productId: input.id!, quantityDelta: delta.toFixed(3), reason: "Ajustement depuis la fiche produit", createdBy: userOpenId });
    });
    return (await db.select().from(products).where(eq(products.id, input.id)).limit(1))[0];
  }
  const id = await db.transaction(async tx => {
    const inserted = await tx.insert(products).values({ ...values, organizationId, quantity: input.quantity });
    const productId = Number(inserted[0].insertId);
    if (Number(input.quantity) !== 0) await tx.insert(stockMovements).values({ organizationId, productId, quantityDelta: input.quantity, reason: "Stock initial", createdBy: userOpenId });
    return productId;
  });
  return (await db.select().from(products).where(eq(products.id, id)).limit(1))[0];
}

export async function listExpenses(organizationId: number) {
  const db = await getDb(); if (!db) throw new Error("Database is not available");
  return db.select().from(expenses).where(eq(expenses.organizationId, organizationId)).orderBy(desc(expenses.createdAt)).limit(200);
}
export async function createExpense(organizationId: number, userOpenId: string, input: { title: string; category: string; amount: string; paymentMethod: "cash" | "card" | "transfer"; note?: string }) {
  const db = await getDb(); if (!db) throw new Error("Database is not available");
  const inserted = await db.insert(expenses).values({ ...input, note: input.note || null, organizationId, createdBy: userOpenId });
  return (await db.select().from(expenses).where(eq(expenses.id, Number(inserted[0].insertId))).limit(1))[0];
}

export async function createSale(organizationId: number, userOpenId: string, input: { customerId?: number; paymentMethod: "cash" | "card" | "transfer" | "credit"; items: { productId: number; quantity: string }[] }) {
  const db = await getDb(); if (!db) throw new Error("Database is not available");
  return db.transaction(async tx => {
    // Serialize sales per organization: invoice numbers are strictly sequential and never collide.
    const lockedOrganization = await tx.select({ id: organizations.id }).from(organizations).where(eq(organizations.id, organizationId)).limit(1).for("update");
    if (!lockedOrganization.length) throw new UserFacingError("Établissement introuvable");

    const requested = new Map<number, bigint>();
    for (const item of input.items) {
      let quantity: bigint;
      try { quantity = toMilli(item.quantity); } catch { throw new UserFacingError("Quantité invalide"); }
      if (quantity <= 0n) throw new UserFacingError("Quantité invalide");
      requested.set(item.productId, (requested.get(item.productId) ?? 0n) + quantity);
    }
    const selected = [] as { product: typeof products.$inferSelect; quantityMilli: bigint; lineCents: bigint }[];
    for (const [productId, quantityMilli] of requested) {
      const product = (await tx.select().from(products).where(and(eq(products.id, productId), eq(products.organizationId, organizationId), eq(products.active, true))).limit(1).for("update"))[0];
      if (!product) throw new UserFacingError("Produit introuvable dans cet établissement");
      if (toMilli(product.quantity) < quantityMilli) throw new UserFacingError(`Stock insuffisant pour ${product.name}`);
      selected.push({ product, quantityMilli, lineCents: lineTotalCents(toCents(product.price), quantityMilli) });
    }
    if (input.customerId) {
      const customer = await tx.select({ id: customers.id }).from(customers).where(and(eq(customers.id, input.customerId), eq(customers.organizationId, organizationId))).limit(1);
      if (!customer.length) throw new UserFacingError("Client introuvable dans cet établissement");
    }
    const totalCents = selected.reduce((sum, item) => sum + item.lineCents, 0n);
    if (totalCents > 9_999_999_999_999n) throw new UserFacingError("Montant total trop élevé");

    const year = new Date().getFullYear();
    const prefix = invoicePrefix(year);
    const sequenceRow = await tx.select({ maxSequence: sql<string | null>`max(cast(substr(${sales.invoiceNumber}, ${prefix.length + 1}) as unsigned))` })
      .from(sales).where(and(eq(sales.organizationId, organizationId), like(sales.invoiceNumber, `${prefix}%`)));
    const invoiceNumber = formatInvoiceNumber(year, Number(sequenceRow[0]?.maxSequence ?? 0) + 1);

    const inserted = await tx.insert(sales).values({ organizationId, customerId: input.customerId ?? null, invoiceNumber, total: formatCents(totalCents), paymentMethod: input.paymentMethod, status: input.paymentMethod === "credit" ? "pending" : "paid", createdBy: userOpenId });
    const saleId = Number(inserted[0].insertId);
    for (const item of selected) {
      const quantityText = formatMilli(item.quantityMilli);
      await tx.insert(saleItems).values({ saleId, productId: item.product.id, productName: item.product.name, quantity: quantityText, unitPrice: item.product.price, lineTotal: formatCents(item.lineCents) });
      // CAST keeps the subtraction in exact DECIMAL arithmetic instead of DOUBLE.
      const stockUpdate = await tx.update(products).set({ quantity: sql`${products.quantity} - CAST(${quantityText} AS DECIMAL(13,3))` }).where(and(eq(products.id, item.product.id), eq(products.organizationId, organizationId), gte(products.quantity, quantityText)));
      if (Number(stockUpdate[0].affectedRows) !== 1) throw new UserFacingError(`Stock insuffisant pour ${item.product.name}`);
      await tx.insert(stockMovements).values({ organizationId, productId: item.product.id, quantityDelta: formatScaledNegative(item.quantityMilli), reason: `Vente ${invoiceNumber}`, createdBy: userOpenId });
    }
    return (await tx.select().from(sales).where(eq(sales.id, saleId)).limit(1))[0];
  });
}
const formatScaledNegative = (milli: bigint) => formatMilli(-milli);
export async function listSales(organizationId: number) {
  const db = await getDb(); if (!db) throw new Error("Database is not available");
  return db.select({ sale: sales, customerName: customers.name }).from(sales).leftJoin(customers, eq(sales.customerId, customers.id)).where(eq(sales.organizationId, organizationId)).orderBy(desc(sales.createdAt), desc(sales.id)).limit(200);
}
export async function getSaleItems(organizationId: number, saleId: number) {
  const db = await getDb(); if (!db) throw new Error("Database is not available");
  const sale = await db.select({ id: sales.id }).from(sales).where(and(eq(sales.id, saleId), eq(sales.organizationId, organizationId))).limit(1);
  if (!sale.length) return null;
  return db.select().from(saleItems).where(eq(saleItems.saleId, saleId));
}
export async function getDashboard(organizationId: number, threshold: number) {
  const db = await getDb(); if (!db) throw new Error("Database is not available");
  const now = new Date(); const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const [salesMonth, expensesMonth, customerCount, lowStock, recentSales] = await Promise.all([
    db.select({ total: sql<string>`coalesce(sum(${sales.total}), 0)`, count: sql<number>`count(*)` }).from(sales).where(and(eq(sales.organizationId, organizationId), gte(sales.createdAt, start), eq(sales.status, "paid"))),
    db.select({ total: sql<string>`coalesce(sum(${expenses.amount}), 0)` }).from(expenses).where(and(eq(expenses.organizationId, organizationId), gte(expenses.createdAt, start))),
    db.select({ count: sql<number>`count(*)` }).from(customers).where(eq(customers.organizationId, organizationId)),
    db.select().from(products).where(and(eq(products.organizationId, organizationId), eq(products.active, true), lte(products.quantity, sql`${products.lowStockAt}`))).orderBy(products.quantity).limit(8),
    listSales(organizationId),
  ]);
  return { sales: salesMonth[0], expenses: expensesMonth[0], customers: customerCount[0]?.count ?? 0, lowStock, recentSales: recentSales.slice(0, 6) };
}
export async function listMembers(organizationId: number) {
  const db = await getDb(); if (!db) throw new Error("Database is not available");
  return db.select({ id: memberships.id, role: memberships.role, roleName: organizationRoles.name, createdAt: memberships.createdAt, name: users.name, email: users.email })
    .from(memberships)
    .leftJoin(users, eq(memberships.userOpenId, users.openId))
    .leftJoin(organizationRoles, and(eq(organizationRoles.organizationId, memberships.organizationId), eq(organizationRoles.roleKey, memberships.role)))
    .where(eq(memberships.organizationId, organizationId));
}

export async function listPlatformOrganizations() {
  const db = await getDb(); if (!db) throw new Error("Database is not available");
  return db.select({ id: organizations.id, name: organizations.name, activity: organizations.activity })
    .from(organizations).orderBy(desc(organizations.createdAt));
}

export async function listOrganizationRoles(organizationId: number) {
  const db = await getDb(); if (!db) throw new Error("Database is not available");
  const rows = await db.select().from(organizationRoles).where(eq(organizationRoles.organizationId, organizationId)).orderBy(organizationRoles.name);
  return rows.map(({ permissions, ...role }) => ({ ...role, permissions: parsePermissions(permissions) }));
}

export async function createOrganizationRole(organizationId: number, name: string, permissions: readonly Permission[]) {
  const db = await getDb(); if (!db) throw new Error("Database is not available");
  const organization = await db.select({ id: organizations.id }).from(organizations).where(eq(organizations.id, organizationId)).limit(1);
  if (!organization.length) return { status: "organization_not_found" as const };
  const roleKey = `custom_${randomBytes(10).toString("hex")}`;
  await db.insert(organizationRoles).values({
    organizationId, roleKey, name: name.trim(), permissions: JSON.stringify([...new Set(permissions)]), isSystem: false,
  });
  return { status: "created" as const, roleKey };
}

export async function updateOrganizationRole(organizationId: number, roleKey: string, name: string, permissions: readonly Permission[]) {
  const db = await getDb(); if (!db) throw new Error("Database is not available");
  if (roleKey === "owner") return "not_found" as const;
  const found = await db.select({ id: organizationRoles.id }).from(organizationRoles)
    .where(and(eq(organizationRoles.organizationId, organizationId), eq(organizationRoles.roleKey, roleKey))).limit(1);
  if (!found.length) return "not_found" as const;
  await db.update(organizationRoles).set({
    name: name.trim(), permissions: JSON.stringify([...new Set(permissions)]),
  }).where(and(eq(organizationRoles.organizationId, organizationId), eq(organizationRoles.roleKey, roleKey)));
  return "updated" as const;
}

export async function deleteOrganizationRole(organizationId: number, roleKey: string) {
  const db = await getDb(); if (!db) throw new Error("Database is not available");
  if (roleKey === "owner") return "not_found" as const;
  return db.transaction(async tx => {
    const found = await tx.select({ id: organizationRoles.id }).from(organizationRoles)
      .where(and(eq(organizationRoles.organizationId, organizationId), eq(organizationRoles.roleKey, roleKey))).limit(1).for("update");
    if (!found.length) return "not_found" as const;
    const assigned = await tx.select({ id: memberships.id }).from(memberships)
      .where(and(eq(memberships.organizationId, organizationId), eq(memberships.role, roleKey))).limit(1);
    if (assigned.length) return "in_use" as const;
    await tx.delete(organizationRoles).where(and(eq(organizationRoles.organizationId, organizationId), eq(organizationRoles.roleKey, roleKey)));
    return "deleted" as const;
  });
}

export async function updateMemberRole(actorOpenId: string, organizationId: number, membershipId: number, roleKey: string) {
  const db = await getDb(); if (!db) throw new Error("Database is not available");
  if (roleKey === "owner") return "invalid_role" as const;
  return db.transaction(async tx => {
    const organization = await tx.select({ id: organizations.id }).from(organizations)
      .where(eq(organizations.id, organizationId)).for("update");
    if (!organization.length) return "organization_not_found" as const;
    const actor = await tx.select({ id: memberships.id }).from(memberships)
      .where(and(eq(memberships.organizationId, organizationId), eq(memberships.userOpenId, actorOpenId), eq(memberships.role, "owner"))).limit(1);
    if (!actor.length) return "forbidden" as const;
    const target = await tx.select({ id: memberships.id, role: memberships.role }).from(memberships)
      .where(and(eq(memberships.organizationId, organizationId), eq(memberships.id, membershipId))).limit(1).for("update");
    if (!target.length) return "not_found" as const;
    if (target[0].role === "owner") return "protected_owner" as const;
    const role = await tx.select({ id: organizationRoles.id }).from(organizationRoles)
      .where(and(eq(organizationRoles.organizationId, organizationId), eq(organizationRoles.roleKey, roleKey))).limit(1);
    if (!role.length) return "invalid_role" as const;
    await tx.update(memberships).set({ role: roleKey }).where(and(eq(memberships.organizationId, organizationId), eq(memberships.id, membershipId)));
    return "updated" as const;
  });
}

export async function listOrganizationCategories(organizationId: number) {
  const db = await getDb(); if (!db) throw new Error("Database is not available");
  return db.select().from(organizationCategories).where(eq(organizationCategories.organizationId, organizationId)).orderBy(organizationCategories.name);
}

export async function createOrganizationCategory(organizationId: number, name: string) {
  const db = await getDb(); if (!db) throw new Error("Database is not available");
  const organization = await db.select({ id: organizations.id }).from(organizations).where(eq(organizations.id, organizationId)).limit(1);
  if (!organization.length) return { status: "organization_not_found" as const };
  const inserted = await db.insert(organizationCategories).values({ organizationId, name: name.trim() });
  return { status: "created" as const, id: Number(inserted[0].insertId) };
}

export async function renameOrganizationCategory(organizationId: number, categoryId: number, name: string) {
  const db = await getDb(); if (!db) throw new Error("Database is not available");
  return db.transaction(async tx => {
    const found = await tx.select().from(organizationCategories)
      .where(and(eq(organizationCategories.organizationId, organizationId), eq(organizationCategories.id, categoryId))).limit(1).for("update");
    if (!found.length) return "not_found" as const;
    await tx.update(products).set({ category: name.trim() })
      .where(and(eq(products.organizationId, organizationId), eq(products.category, found[0].name)));
    await tx.update(organizationCategories).set({ name: name.trim() })
      .where(and(eq(organizationCategories.organizationId, organizationId), eq(organizationCategories.id, categoryId)));
    return "updated" as const;
  });
}

export async function deleteOrganizationCategory(organizationId: number, categoryId: number) {
  const db = await getDb(); if (!db) throw new Error("Database is not available");
  return db.transaction(async tx => {
    const found = await tx.select().from(organizationCategories)
      .where(and(eq(organizationCategories.organizationId, organizationId), eq(organizationCategories.id, categoryId))).limit(1).for("update");
    if (!found.length) return "not_found" as const;
    const used = await tx.select({ id: products.id }).from(products)
      .where(and(eq(products.organizationId, organizationId), eq(products.category, found[0].name))).limit(1);
    if (used.length) return "in_use" as const;
    await tx.delete(organizationCategories).where(and(eq(organizationCategories.organizationId, organizationId), eq(organizationCategories.id, categoryId)));
    return "deleted" as const;
  });
}


export async function addExistingUserToOrganization(
  actorOpenId: string,
  organizationId: number,
  email: string,
  role: string,
): Promise<{ status: "added" | "not_found" | "ambiguous" | "already_member" | "forbidden" | "invalid_role" | "organization_not_found" }> {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const normalizedEmail = email.trim().toLowerCase();

  return db.transaction(async tx => {
    // Serialize concurrent membership additions for this organization without a schema migration.
    const organization = await tx.select({ id: organizations.id }).from(organizations)
      .where(eq(organizations.id, organizationId)).for("update");
    if (!organization.length) return { status: "organization_not_found" };
    const owner = await tx.select({ id: memberships.id }).from(memberships)
      .where(and(eq(memberships.organizationId, organizationId), eq(memberships.userOpenId, actorOpenId), eq(memberships.role, "owner"))).limit(1);
    if (!owner.length) return { status: "forbidden" };
    if (role === "owner") return { status: "invalid_role" };
    const allowedRole = await tx.select({ id: organizationRoles.id }).from(organizationRoles)
      .where(and(eq(organizationRoles.organizationId, organizationId), eq(organizationRoles.roleKey, role))).limit(1);
    if (!allowedRole.length) return { status: "invalid_role" };
    const matches = await tx.select({ openId: users.openId }).from(users)
      .where(sql`lower(${users.email}) = ${normalizedEmail}`).limit(2);
    if (matches.length === 0) return { status: "not_found" };
    if (matches.length > 1) return { status: "ambiguous" };

    const existing = await tx.select({ id: memberships.id }).from(memberships)
      .where(and(eq(memberships.organizationId, organizationId), eq(memberships.userOpenId, matches[0].openId))).limit(1);
    if (existing.length > 0) return { status: "already_member" };

    await tx.insert(memberships).values({ organizationId, userOpenId: matches[0].openId, role });
    return { status: "added" };
  });
}

export async function revokeSession(jti: string, userOpenId: string, expiresAt: Date) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  await db.insert(revokedSessions).values({ jti, userOpenId, expiresAt }).onDuplicateKeyUpdate({ set: { expiresAt } });
  // Opportunistic purge: expired tokens are rejected by signature expiry anyway.
  await db.delete(revokedSessions).where(lt(revokedSessions.expiresAt, new Date()));
}

export async function isSessionRevoked(jti: string): Promise<boolean> {
  const db = await getDb();
  if (!db) throw new Error("Session revocation storage is unavailable");
  try {
    const rows = await db.select({ jti: revokedSessions.jti }).from(revokedSessions).where(eq(revokedSessions.jti, jti)).limit(1);
    return rows.length > 0;
  } catch (error) {
    // Missing revocation storage must fail closed for tokens carrying a jti.
    if (isMissingTableError(error)) throw new Error("Session revocation migration 0009 is required", { cause: error });
    throw error;
  }
}
