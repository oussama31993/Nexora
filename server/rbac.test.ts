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
  createSale: vi.fn(),
  addExistingUserToOrganization: vi.fn(),
  updateMemberRole: vi.fn(),
  listPlatformOrganizations: vi.fn(),
  listOrganizationRoles: vi.fn(),
  createOrganizationRole: vi.fn(),
  updateOrganizationRole: vi.fn(),
  deleteOrganizationRole: vi.fn(),
  listOrganizationCategories: vi.fn(),
  createOrganizationCategory: vi.fn(),
  renameOrganizationCategory: vi.fn(),
  deleteOrganizationCategory: vi.fn(),
  getLocalCredentialByEmail: vi.fn(),
  recordLocalLoginFailure: vi.fn(),
  recordLocalLoginSuccess: vi.fn(),
  updateInitialLocalPassword: vi.fn(),
  createLocalAccountForOrganization: vi.fn(),
  isLocalAuthAvailable: vi.fn(),
}));

const labMocks = vi.hoisted(() => ({
  listLabWorkspace: vi.fn(), createLabPatient: vi.fn(), createLabTest: vi.fn(), createLabRequest: vi.fn(),
  updateLabSample: vi.fn(), saveLabResult: vi.fn(), validateLabResult: vi.fn(), createLabPayment: vi.fn(),
}));
const clinicMocks = vi.hoisted(() => ({
  listClinicWorkspace: vi.fn(), createClinicPatient: vi.fn(), createClinicAppointment: vi.fn(),
  updateClinicAppointment: vi.fn(), createClinicConsultation: vi.fn(), createClinicPrescription: vi.fn(),
  updateClinicPrescription: vi.fn(), createClinicLabRequests: vi.fn(), listClinicClinicalRecords: vi.fn(),
}));
const licenseMocks = vi.hoisted(() => ({
  assertOrganizationLicense: vi.fn(), grantOrRenewOrganizationLicense: vi.fn(), issueOfflineCertificate: vi.fn(),
  listPlatformLicenses: vi.fn(), setLicenseEnforcementEnabled: vi.fn(), suspendOrganizationLicense: vi.fn(),
}));

vi.mock("./db", () => dbMocks);
vi.mock("./lab-db", () => labMocks);
vi.mock("./clinic-db", () => clinicMocks);
vi.mock("./license-service", async importOriginal => ({
  ...await importOriginal<typeof import("./license-service")>(),
  ...licenseMocks,
}));
vi.mock("./_core/passwords", () => ({
  burnPasswordCheck: vi.fn(),
  hashPassword: vi.fn().mockResolvedValue("scrypt$test-hash"),
  verifyPassword: vi.fn(),
}));

import { appRouter } from "./routers";
import { LicenseAccessDeniedError } from "./license-service";

const org = { id: 7, lowStockThreshold: 5, activity: "medical-lab" };
function caller(role: string, accessible = true, organization = org, permissions?: string[], userRole = "user") {
  dbMocks.getOrganizationAccess.mockResolvedValue(accessible ? { organization, role, permissions } : null);
  return appRouter.createCaller({
    user: { openId: "member-1", role: userRole } as never,
    req: {} as never,
    res: {} as never,
  });
}
const input = { organizationId: 7 };
const customer = { ...input, name: "Client" };
const product = { ...input, name: "Article", unit: "unité", price: "10", cost: "4", quantity: "2", lowStockAt: "1" };

beforeEach(() => { vi.clearAllMocks(); dbMocks.isLocalAuthAvailable.mockResolvedValue(true); licenseMocks.assertOrganizationLicense.mockResolvedValue(undefined); });

describe("NEXORA RBAC server enforcement", () => {
  it("allows a cashier to create a customer but rejects customer edits", async () => {
    dbMocks.saveCustomer.mockResolvedValue({ id: 1 });
    await expect(caller("cashier").customers.save(customer)).resolves.toEqual({ id: 1 });
    await expect(caller("cashier").customers.save({ ...customer, id: 1 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(dbMocks.saveCustomer).toHaveBeenCalledTimes(1);
  });

  it("trims category names before passing product writes to persistence", async () => {
    dbMocks.saveProduct.mockResolvedValue({ id: 1 });
    await caller("owner").products.save({ ...product, category: "  Pharmacie  " });
    expect(dbMocks.saveProduct).toHaveBeenCalledWith(7, "member-1", expect.objectContaining({ category: "Pharmacie" }));
    await caller("owner").products.save({ ...product, category: "   " });
    expect(dbMocks.saveProduct).toHaveBeenLastCalledWith(7, "member-1", expect.objectContaining({ category: undefined }));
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

  it("blocks licensed business routes server-side when a tenant license is suspended", async () => {
    licenseMocks.assertOrganizationLicense.mockRejectedValueOnce(new LicenseAccessDeniedError("La licence NEXORA de cet établissement est suspendue."));
    await expect(caller("owner").customers.list(input)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(dbMocks.listCustomers).not.toHaveBeenCalled();
  });

  it("reserves license administration for the global admin and checks certificate membership", async () => {
    await expect(caller("owner").platform.licenses.grantOrRenew(input)).rejects.toMatchObject({ code: "FORBIDDEN" });
    licenseMocks.grantOrRenewOrganizationLicense.mockResolvedValue({ organizationId: 7 });
    await expect(caller("viewer", true, org, undefined, "admin").platform.licenses.grantOrRenew(input)).resolves.toEqual({ organizationId: 7 });
    await expect(caller("owner", false).licenses.certificate(input)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(licenseMocks.issueOfflineCertificate).not.toHaveBeenCalled();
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

  it("allows only the global users.role=admin account to manage per-store definitions", async () => {
    const admin = caller("viewer", true, org, undefined, "admin");
    dbMocks.listPlatformOrganizations.mockResolvedValue([{ id: 7, name: "Magasin A", activity: "retail" }]);
    dbMocks.listOrganizationRoles.mockResolvedValue([{ roleKey: "manager", name: "Responsable", permissions: ["dashboard:read"] }]);
    dbMocks.listOrganizationCategories.mockResolvedValue([{ id: 1, name: "Épicerie" }]);
    dbMocks.createOrganizationRole.mockResolvedValue({ status: "created", roleKey: "custom_new" });
    dbMocks.updateOrganizationRole.mockResolvedValue("updated");
    dbMocks.deleteOrganizationRole.mockResolvedValue("deleted");
    dbMocks.createOrganizationCategory.mockResolvedValue({ status: "created", id: 2 });
    dbMocks.renameOrganizationCategory.mockResolvedValue("updated");
    dbMocks.deleteOrganizationCategory.mockResolvedValue("deleted");

    await expect(admin.platform.organizations()).resolves.toHaveLength(1);
    await expect(admin.platform.roles.list(input)).resolves.toHaveLength(1);
    await expect(admin.platform.categories.list(input)).resolves.toHaveLength(1);
    await expect(admin.platform.roles.create({ ...input, name: "Pharmacien", permissions: ["products:read", "products:create"] })).resolves.toEqual({ success: true, roleKey: "custom_new" });
    await expect(admin.platform.roles.update({ ...input, role: "manager", name: "Responsable magasin", permissions: ["dashboard:read"] })).resolves.toEqual({ success: true });
    await expect(admin.platform.roles.delete({ ...input, role: "manager" })).resolves.toEqual({ success: true });
    await expect(admin.platform.categories.create({ ...input, name: "Matériel médical" })).resolves.toEqual({ success: true, id: 2 });
    await expect(admin.platform.categories.rename({ ...input, categoryId: 1, name: "Épicerie fine" })).resolves.toEqual({ success: true });
    await expect(admin.platform.categories.delete({ ...input, categoryId: 1 })).resolves.toEqual({ success: true });

    await expect(caller("owner").platform.roles.create({ ...input, name: "Illégal", permissions: [] })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller("owner").platform.categories.delete({ ...input, categoryId: 1 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller("viewer", false).workspace.members(input)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(dbMocks.createOrganizationRole).toHaveBeenCalledTimes(1);
    expect(dbMocks.createOrganizationCategory).toHaveBeenCalledTimes(1);
  });

  it("lets only a store owner assign a role in that same store and protects the owner role", async () => {
    dbMocks.updateMemberRole.mockResolvedValue("updated");
    const payload = { ...input, membershipId: 15, role: "custom_pharmacist" };
    await expect(caller("owner").workspace.updateMemberRole(payload)).resolves.toEqual({ success: true });
    expect(dbMocks.updateMemberRole).toHaveBeenCalledWith("member-1", 7, 15, "custom_pharmacist");
    await expect(caller("manager").workspace.updateMemberRole(payload)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller("owner", false).workspace.updateMemberRole(payload)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller("owner").workspace.updateMemberRole({ ...payload, role: "owner" as never })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(dbMocks.updateMemberRole).toHaveBeenCalledTimes(1);
  });

  it("uses custom permissions for each store and fails closed when a permission is absent", async () => {
    dbMocks.saveProduct.mockResolvedValue({ id: 4 });
    const custom = caller("stock_clerk", true, org, ["products:read", "products:create"]);
    await expect(custom.products.save(product)).resolves.toEqual({ id: 4 });
    await expect(custom.sales.create({ ...input, paymentMethod: "cash", items: [{ productId: 1, quantity: "1" }] })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller("stock_clerk", true, org, []).products.save(product)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller("stock_clerk", false, { ...org, id: 8 }, ["products:create"]).products.save(product)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(dbMocks.saveProduct).toHaveBeenCalledTimes(1);
  });

  it("rejects custom roles attempting to receive the owner-only add-member permission", async () => {
    const admin = caller("viewer", true, org, undefined, "admin");
    await expect(admin.platform.roles.create({ ...input, name: "Gestionnaire", permissions: ["team:add"] })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(dbMocks.createOrganizationRole).not.toHaveBeenCalled();
  });

  it("allows only the owner to attach an existing NEXORA account and reports membership conflicts", async () => {
    const payload = { ...input, email: "personne@example.com", role: "manager" as const };
    dbMocks.addExistingUserToOrganization.mockResolvedValue({ status: "added" });
    await expect(caller("owner").workspace.addMember(payload)).resolves.toEqual({ success: true });
    expect(dbMocks.addExistingUserToOrganization).toHaveBeenCalledWith("member-1", 7, "personne@example.com", "manager");

    dbMocks.addExistingUserToOrganization.mockResolvedValue({ status: "not_found" });
    await expect(caller("owner").workspace.addMember(payload)).rejects.toMatchObject({ code: "NOT_FOUND" });
    dbMocks.addExistingUserToOrganization.mockResolvedValue({ status: "already_member" });
    await expect(caller("owner").workspace.addMember(payload)).rejects.toMatchObject({ code: "CONFLICT" });
    dbMocks.addExistingUserToOrganization.mockResolvedValue({ status: "ambiguous" });
    await expect(caller("owner").workspace.addMember(payload)).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(caller("manager").workspace.addMember(payload)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller("owner", false).workspace.addMember(payload)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller("owner").workspace.addMember({ ...payload, role: "owner" as never })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("allows only the owner to create a local member and never accepts the owner role", async () => {
    dbMocks.createLocalAccountForOrganization.mockResolvedValue("created");
    const payload = { ...input, name: "Nouvel intervenant", email: "membre@example.com", password: "motdepasseinitial-long", role: "cashier" as const };
    await expect(caller("owner").workspace.createLocalMember(payload)).resolves.toEqual({ success: true });
    expect(dbMocks.createLocalAccountForOrganization).toHaveBeenCalledWith("member-1", 7, expect.objectContaining({
      emailNormalized: "membre@example.com", role: "cashier", passwordHash: "scrypt$test-hash",
    }));
    await expect(caller("manager").workspace.createLocalMember(payload)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller("owner").workspace.createLocalMember({ ...payload, role: "owner" as never })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(dbMocks.createLocalAccountForOrganization).toHaveBeenCalledTimes(1);
  });

  it("blocks local account creation until the credential migration is available", async () => {
    dbMocks.isLocalAuthAvailable.mockResolvedValue(false);
    const payload = { ...input, name: "Nouvel intervenant", email: "membre@example.com", password: "motdepasseinitial-long", role: "viewer" as const };
    await expect(caller("owner").workspace.createLocalMember(payload)).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(dbMocks.createLocalAccountForOrganization).not.toHaveBeenCalled();
  });

  it("refuses an existing email and cross-organization member creation", async () => {
    dbMocks.createLocalAccountForOrganization.mockResolvedValue("email_exists");
    const payload = { ...input, name: "Nouvel intervenant", email: "membre@example.com", password: "motdepasseinitial-long", role: "viewer" as const };
    await expect(caller("owner").workspace.createLocalMember(payload)).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(caller("owner", false).workspace.createLocalMember(payload)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(dbMocks.createLocalAccountForOrganization).toHaveBeenCalledTimes(1);
  });

  it("allows cashier reception but requests a workspace without result access", async () => {
    labMocks.createLabPatient.mockResolvedValue({ id: 1, patientNumber: "PAT-0000001" });
    labMocks.listLabWorkspace.mockResolvedValue({ patients: [], tests: [], requests: [], samples: [], items: [], payments: [] });
    await expect(caller("cashier").lab.workspace(input)).resolves.toEqual({ patients: [], tests: [], requests: [], samples: [], items: [], payments: [] });
    expect(labMocks.listLabWorkspace).toHaveBeenCalledWith(7, false);
    await expect(caller("cashier").lab.createPatient({ ...input, fullName: "Patient de test" })).resolves.toBeDefined();
    expect(labMocks.createLabPatient).toHaveBeenCalledTimes(1);
    await expect(caller("cashier").lab.saveResult({ ...input, itemId: 1, result: "test" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller("cashier").lab.validateResult({ ...input, itemId: 1 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller("cashier").lab.createTest({ ...input, code: "T1", name: "Analyse", sampleType: "sang", price: "0" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(labMocks.saveLabResult).not.toHaveBeenCalled();
    expect(labMocks.validateLabResult).not.toHaveBeenCalled();
    expect(labMocks.createLabTest).not.toHaveBeenCalled();
  });

  it("restricts lab workspace by role, organization membership and business profile", async () => {
    await expect(caller("viewer").lab.workspace(input)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(labMocks.listLabWorkspace).not.toHaveBeenCalled();
    await expect(caller("owner", false).lab.workspace(input)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller("owner", true, { ...org, activity: "retail" }).lab.workspace(input)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(labMocks.listLabWorkspace).not.toHaveBeenCalled();
  });

  it("returns result-capable workspace data only to owner and manager", async () => {
    labMocks.listLabWorkspace.mockResolvedValue({ patients: [], tests: [], requests: [], samples: [], items: [], payments: [] });
    await caller("manager").lab.workspace(input);
    expect(labMocks.listLabWorkspace).toHaveBeenLastCalledWith(7, true);
    await caller("owner").lab.workspace(input);
    expect(labMocks.listLabWorkspace).toHaveBeenLastCalledWith(7, true);
  });

  it("allows clinic reception for cashier but excludes consultation notes and blocks consultation writes", async () => {
    const clinicOrg = { ...org, activity: "health-clinic" };
    clinicMocks.listClinicWorkspace.mockResolvedValue({ patients: [], appointments: [], consultations: [] });
    clinicMocks.createClinicPatient.mockResolvedValue({ id: 1 });
    clinicMocks.createClinicAppointment.mockResolvedValue({ id: 2 });
    await expect(caller("cashier", true, clinicOrg).clinic.workspace(input)).resolves.toEqual({ patients: [], appointments: [], consultations: [] });
    expect(clinicMocks.listClinicWorkspace).toHaveBeenCalledWith(7, false);
    await expect(caller("cashier", true, clinicOrg).clinic.createPatient({ ...input, fullName: "Patient de test" })).resolves.toEqual({ id: 1 });
    await expect(caller("cashier", true, clinicOrg).clinic.createAppointment({
      ...input, patientId: 1, appointmentType: "Consultation", scheduledAt: "2026-12-01T09:00:00.000Z",
    })).resolves.toBeDefined();
    await expect(caller("cashier", true, clinicOrg).clinic.createConsultation({
      ...input, patientId: 1, consultationType: "Suivi", notes: "Note privée",
    })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(clinicMocks.createClinicConsultation).not.toHaveBeenCalled();
  });

  it("restricts clinic consultations to owner/manager and rejects non-clinic or cross-organization access", async () => {
    const clinicOrg = { ...org, activity: "health-clinic" };
    clinicMocks.listClinicWorkspace.mockResolvedValue({ patients: [], appointments: [], consultations: [] });
    clinicMocks.createClinicConsultation.mockResolvedValue({ id: 9 });
    await caller("owner", true, clinicOrg).clinic.workspace(input);
    expect(clinicMocks.listClinicWorkspace).toHaveBeenLastCalledWith(7, true);
    await caller("manager", true, clinicOrg).clinic.workspace(input);
    expect(clinicMocks.listClinicWorkspace).toHaveBeenLastCalledWith(7, true);
    await expect(caller("manager", true, clinicOrg).clinic.createConsultation({
      ...input, patientId: 1, consultationType: "Suivi", notes: "Note privée",
    })).resolves.toEqual({ id: 9 });
    await expect(caller("viewer", true, clinicOrg).clinic.workspace(input)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller("owner", false, clinicOrg).clinic.workspace(input)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller("owner", true, { ...clinicOrg, activity: "retail" }).clinic.workspace(input)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("restricts clinical records and prescription creation/modification to authorized clinic roles", async () => {
    const clinicOrg = { ...org, activity: "health-clinic" };
    const item = { medicineLabel: "Produit", dosage: "Selon prescription" };
    const prescription = { ...input, patientId: 4, items: [item] };
    clinicMocks.listClinicClinicalRecords.mockResolvedValue({ prescriptions: [], labRequests: [] });
    clinicMocks.createClinicPrescription.mockResolvedValue({ id: 12 });
    clinicMocks.updateClinicPrescription.mockResolvedValue({ success: true });
    clinicMocks.createClinicLabRequests.mockResolvedValue({ success: true, count: 1 });

    await expect(caller("cashier", true, clinicOrg).clinic.clinicalRecords(input)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller("cashier", true, clinicOrg).clinic.updatePrescription({ ...input, prescriptionId: 12, items: [item] })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(clinicMocks.listClinicClinicalRecords).not.toHaveBeenCalled();
    expect(clinicMocks.updateClinicPrescription).not.toHaveBeenCalled();

    await expect(caller("manager", true, clinicOrg).clinic.clinicalRecords(input)).resolves.toEqual({ prescriptions: [], labRequests: [] });
    await expect(caller("manager", true, clinicOrg).clinic.createPrescription(prescription)).resolves.toEqual({ id: 12 });
    await expect(caller("owner", true, clinicOrg).clinic.updatePrescription({ ...input, prescriptionId: 12, items: [item] })).resolves.toEqual({ success: true });
    await expect(caller("manager", true, clinicOrg).clinic.createLabRequests({ ...input, patientId: 4, analyses: ["Hémogramme"] })).resolves.toMatchObject({ count: 1 });
    await expect(caller("owner", false, clinicOrg).clinic.updatePrescription({ ...input, prescriptionId: 12, items: [item] })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller("owner", true, { ...clinicOrg, activity: "retail" }).clinic.updatePrescription({ ...input, prescriptionId: 12, items: [item] })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
