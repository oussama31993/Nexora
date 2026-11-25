import { beforeEach, describe, expect, it, vi } from "vitest";

const dbMocks = vi.hoisted(() => ({
  getOrganizationAccess: vi.fn(),
  listCustomers: vi.fn(),
  saveCustomer: vi.fn(),
  listProducts: vi.fn(),
  saveProduct: vi.fn(),
  listExpenses: vi.fn(),
  createExpense: vi.fn(),
  listSales: vi.fn(),
  getSaleItems: vi.fn(),
  getDashboard: vi.fn(),
  listMembers: vi.fn(),
  updateOrganization: vi.fn(),
  createOrganization: vi.fn(),
  listOrganizations: vi.fn(),
  createSale: vi.fn(),
}));

vi.mock("./db", () => dbMocks);

import { appRouter } from "./routers";

const org = { id: 7, lowStockThreshold: 5 };
function caller(role: string, accessible = true) {
  dbMocks.getOrganizationAccess.mockResolvedValue(accessible ? { organization: org, role } : null);
  return appRouter.createCaller({
    user: { openId: "member-1", role: "user" } as never,
    req: {} as never,
    res: {} as never,
  });
}
const input = { organizationId: 7 };
const customer = { ...input, name: "Client" };
const product = { ...input, name: "Article", unit: "unité", price: "10", cost: "4", quantity: "2", lowStockAt: "1" };

beforeEach(() => vi.clearAllMocks());

describe("NEXORA RBAC server enforcement", () => {
  it("allows a cashier to create a customer but rejects customer edits", async () => {
    dbMocks.saveCustomer.mockResolvedValue({ id: 1 });
    await expect(caller("cashier").customers.save(customer)).resolves.toEqual({ id: 1 });
    await expect(caller("cashier").customers.save({ ...customer, id: 1 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(dbMocks.saveCustomer).toHaveBeenCalledTimes(1);
  });

  it("redacts purchase cost for cashier and viewer at the server boundary", async () => {
    dbMocks.listProducts.mockResolvedValue([{ id: 1, organizationId: 7, name: "Article", cost: "4.00" }]);
    await expect(caller("cashier").products.list(input)).resolves.toEqual([
      { id: 1, organizationId: 7, name: "Article", cost: null },
    ]);
    await expect(caller("viewer").products.list(input)).resolves.toEqual([
      { id: 1, organizationId: 7, name: "Article", cost: null },
    ]);
  });

  it("rejects cashier access to expenses, financial dashboard, settings and the member roster", async () => {
    const api = caller("cashier");
    await expect(api.expenses.list(input)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(api.dashboard(input)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(api.workspace.members(input)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(api.workspace.update({ ...input, name: "Changed" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(dbMocks.listExpenses).not.toHaveBeenCalled();
    expect(dbMocks.listMembers).not.toHaveBeenCalled();
    expect(dbMocks.updateOrganization).not.toHaveBeenCalled();
  });

  it("allows a manager to read the dashboard, expenses and member roster and update settings", async () => {
    dbMocks.getDashboard.mockResolvedValue({ sales: { total: "0", count: 0 } });
    dbMocks.listExpenses.mockResolvedValue([]);
    dbMocks.listMembers.mockResolvedValue([]);
    dbMocks.updateOrganization.mockResolvedValue({ id: 7, name: "Updated" });
    const api = caller("manager");
    await expect(api.dashboard(input)).resolves.toMatchObject({ sales: { total: "0" } });
    await expect(api.expenses.list(input)).resolves.toEqual([]);
    await expect(api.workspace.members(input)).resolves.toEqual([]);
    await expect(api.workspace.update({ ...input, name: "Updated" })).resolves.toMatchObject({ name: "Updated" });
  });

  it("denies viewer access to sales and all writes, while allowing owner sales access", async () => {
    await expect(caller("viewer").sales.list(input)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller("viewer").customers.save(customer)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller("viewer").products.save(product)).rejects.toMatchObject({ code: "FORBIDDEN" });
    dbMocks.listSales.mockResolvedValue([]);
    await expect(caller("owner").sales.list(input)).resolves.toEqual([]);
    expect(dbMocks.listSales).toHaveBeenCalledTimes(1);
  });

  it("checks membership before role permissions and denies cross-organization IDs", async () => {
    await expect(caller("owner", false).customers.list(input)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(dbMocks.listCustomers).not.toHaveBeenCalled();
  });

  it("fails closed for unknown roles", async () => {
    await expect(caller("unrecognized-role").products.list(input)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
