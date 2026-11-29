// Runs against a real MySQL/MariaDB database with all migrations applied:
//   TEST_DATABASE_URL=mysql://user:pass@127.0.0.1:3306/nexora_test pnpm test
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
describe.skipIf(!url)("sales on a real database", () => {
  let db: typeof import("./db");
  let schema: typeof import("../drizzle/schema");
  let drizzleDb: NonNullable<Awaited<ReturnType<typeof import("./db").getDb>>>;
  let userOpenId: string;
  let organizationId: number;
  let otherOrganizationId: number;
  const year = new Date().getFullYear();

  async function product(price: string, quantity: string, org = organizationId, name = "Article") {
    const inserted = await drizzleDb.insert(schema.products).values({ organizationId: org, name, unit: "unité", price, cost: "0", quantity, lowStockAt: "1" });
    return Number(inserted[0].insertId);
  }
  async function stock(productId: number) {
    const { eq } = await import("drizzle-orm");
    return (await drizzleDb.select().from(schema.products).where(eq(schema.products.id, productId)))[0].quantity;
  }

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    db = await import("./db");
    schema = await import("../drizzle/schema");
    drizzleDb = (await db.getDb())!;
    userOpenId = `it_${Date.now()}`;
    await drizzleDb.insert(schema.users).values({ openId: userOpenId, name: "Integration", loginMethod: "local" });
    organizationId = (await db.createOrganization(userOpenId, "Org A", "Commerce")).id;
    otherOrganizationId = (await db.createOrganization(userOpenId, "Org B", "Commerce")).id;
  });
  afterAll(async () => { /* the test database is disposable */ });

  it("computes line totals exactly and subtracts stock in exact decimals", async () => {
    const id = await product("0.15", "10.000");
    const sale = await db.createSale(organizationId, userOpenId, { paymentMethod: "cash", items: [{ productId: id, quantity: "1.5" }] });
    expect(sale.total).toBe("0.23"); // doubles give 0.22
    expect(await stock(id)).toBe("8.500");
    const tenth = await product("1.00", "10.000");
    for (let i = 0; i < 3; i += 1) await db.createSale(organizationId, userOpenId, { paymentMethod: "cash", items: [{ productId: tenth, quantity: "0.1" }] });
    expect(await stock(tenth)).toBe("9.700");
    const items = await db.getSaleItems(organizationId, sale.id);
    expect(items?.[0]).toMatchObject({ quantity: "1.500", unitPrice: "0.15", lineTotal: "0.23" });
  });

  it("numbers invoices sequentially per organization and rejects duplicates in the database", async () => {
    const id = await product("2.00", "100.000", otherOrganizationId);
    const numbers: string[] = [];
    for (let i = 0; i < 3; i += 1) numbers.push((await db.createSale(otherOrganizationId, userOpenId, { paymentMethod: "card", items: [{ productId: id, quantity: "1" }] })).invoiceNumber);
    expect(numbers).toEqual([1, 2, 3].map(n => `NX-${year}-${String(n).padStart(6, "0")}`));
    const { isDuplicateEntryError } = await import("./_core/userError");
    const duplicate = drizzleDb.insert(schema.sales).values({ organizationId: otherOrganizationId, invoiceNumber: numbers[0], total: "1.00", paymentMethod: "cash", createdBy: userOpenId });
    await expect(duplicate).rejects.toSatisfy(isDuplicateEntryError);
  });

  it("never oversells under concurrency and keeps invoice numbers unique and gapless", async () => {
    const { eq, like, and } = await import("drizzle-orm");
    const org = (await db.createOrganization(userOpenId, "Org Concurrent", "Commerce")).id;
    const id = await product("3.00", "5.000", org);
    const results = await Promise.allSettled(Array.from({ length: 12 }, () => db.createSale(org, userOpenId, { paymentMethod: "cash", items: [{ productId: id, quantity: "1" }] })));
    const ok = results.filter(r => r.status === "fulfilled");
    const failed = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(ok).toHaveLength(5);
    expect(failed).toHaveLength(7);
    const { UserFacingError } = await import("./_core/userError");
    for (const failure of failed) { expect(failure.reason).toBeInstanceOf(UserFacingError); expect(failure.reason.message).toContain("Stock insuffisant"); }
    expect(await stock(id)).toBe("0.000");
    const rows = await drizzleDb.select().from(schema.sales).where(and(eq(schema.sales.organizationId, org), like(schema.sales.invoiceNumber, `NX-${year}-%`)));
    expect(rows.map(r => r.invoiceNumber).sort()).toEqual([1, 2, 3, 4, 5].map(n => `NX-${year}-${String(n).padStart(6, "0")}`));
    const movements = await drizzleDb.select().from(schema.stockMovements).where(eq(schema.stockMovements.productId, id));
    expect(movements).toHaveLength(5);
  });

  it("reads items of any sale, including those beyond the latest 200, and only within the organization", async () => {
    const org = (await db.createOrganization(userOpenId, "Org Old Sales", "Commerce")).id;
    const id = await product("5.00", "50.000", org);
    const first = await db.createSale(org, userOpenId, { paymentMethod: "cash", items: [{ productId: id, quantity: "2" }] });
    await drizzleDb.insert(schema.sales).values(Array.from({ length: 205 }, (_, i) => ({ organizationId: org, invoiceNumber: `LEGACY-${i}`, total: "1.00", paymentMethod: "cash" as const, createdBy: userOpenId })));
    const listed = await db.listSales(org);
    expect(listed.some(row => row.sale.id === first.id)).toBe(false); // outside the 200-row window
    expect(await db.getSaleItems(org, first.id)).toHaveLength(1); // the old code answered NOT_FOUND here
    expect(await db.getSaleItems(organizationId, first.id)).toBeNull(); // other tenant
  });

  it("keeps tenants apart and reports validation problems as user-facing errors", async () => {
    const foreign = await product("1.00", "5.000", otherOrganizationId, "Foreign");
    const { UserFacingError } = await import("./_core/userError");
    await expect(db.createSale(organizationId, userOpenId, { paymentMethod: "cash", items: [{ productId: foreign, quantity: "1" }] })).rejects.toBeInstanceOf(UserFacingError);
    const own = await product("1.00", "5.000");
    await expect(db.createSale(organizationId, userOpenId, { paymentMethod: "cash", items: [{ productId: own, quantity: "0" }] })).rejects.toThrow("Quantité invalide");
    await expect(db.createSale(organizationId, userOpenId, { paymentMethod: "cash", items: [{ productId: own, quantity: "6" }] })).rejects.toThrow("Stock insuffisant");
    expect(await stock(own)).toBe("5.000");
  });

  it("revokes sessions server-side and purges expired entries", async () => {
    await db.revokeSession("jti-live", userOpenId, new Date(Date.now() + 60_000));
    expect(await db.isSessionRevoked("jti-live")).toBe(true);
    expect(await db.isSessionRevoked("jti-unknown")).toBe(false);
    await db.revokeSession("jti-old", userOpenId, new Date(Date.now() - 60_000));
    await db.revokeSession("jti-trigger", userOpenId, new Date(Date.now() + 60_000)); // purge runs on revoke
    expect(await db.isSessionRevoked("jti-old")).toBe(false);
    expect(await db.isSessionRevoked("jti-live")).toBe(true);
  });

  it("stamps the password change in whole seconds", async () => {
    const openId = `it_local_${Date.now()}`;
    await drizzleDb.insert(schema.users).values({ openId, name: "Local", loginMethod: "local" });
    await drizzleDb.insert(schema.localCredentials).values({ userOpenId: openId, emailNormalized: `${openId}@example.test`, passwordHash: "x", mustChangePassword: true });
    expect(await db.updateInitialLocalPassword(openId, "new-hash")).toBe(1);
    const status = await db.getLocalCredentialStatus(openId);
    expect(status?.mustChangePassword).toBe(false);
    expect(status?.sessionVersion).toBe(1);
    expect(status?.passwordChangedAt).toBeInstanceOf(Date);
    expect(status!.passwordChangedAt!.getTime() % 1000).toBe(0);
    expect(Math.abs(Date.now() - status!.passwordChangedAt!.getTime())).toBeLessThan(5000);
  });
});
