import { COOKIE_NAME } from "@shared/const";
import { parse as parseCookieHeader } from "cookie";
import { hasPermission, canReadProductCost, permissionKeys, roleLabels, rolePermissions, type Permission } from "@shared/rbac";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import {
  getOrganizationAccess, listOrganizations, createOrganization, updateOrganization,
  listCustomers, saveCustomer, listProducts, saveProduct, listExpenses, createExpense,
  createSale, listSales, getSaleItems, getDashboard, listMembers, addExistingUserToOrganization,
  listPlatformOrganizations, listOrganizationRoles, createOrganizationRole, updateOrganizationRole, deleteOrganizationRole,
  updateMemberRole, listOrganizationCategories, createOrganizationCategory, renameOrganizationCategory, deleteOrganizationCategory,
  getLocalCredentialByEmail, recordLocalLoginFailure, recordLocalLoginSuccess,
  updateInitialLocalPassword, createLocalAccountForOrganization, isLocalAuthAvailable, revokeSession,
} from "./db";
import { getSessionCookieOptions } from "./_core/cookies";
import { sdk } from "./_core/sdk";
import { burnPasswordCheck, hashPassword, verifyPassword } from "./_core/passwords";
import { systemRouter } from "./_core/systemRouter";
import { isDuplicateEntryError, publicErrorMessage } from "./_core/userError";
import { publicProcedure, protectedProcedure, router } from "./_core/trpc";
import { createLabPatient, createLabTest, createLabRequest, createLabPayment, listLabWorkspace, saveLabResult, updateLabSample, validateLabResult } from "./lab-db";
import { createClinicAppointment, createClinicConsultation, createClinicLabRequests, createClinicPatient, createClinicPrescription, listClinicClinicalRecords, listClinicWorkspace, updateClinicAppointment, updateClinicPrescription } from "./clinic-db";
import { assertOrganizationLicense, grantOrRenewOrganizationLicense, issueOfflineCertificate, LicenseAccessDeniedError, listPlatformLicenses, setLicenseEnforcementEnabled, suspendOrganizationLicense } from "./license-service";

async function assertPermission(userOpenId: string, organizationId: number, permission: Permission) {
  const access = await getOrganizationAccess(userOpenId, organizationId);
  if (!access) throw new TRPCError({ code: "FORBIDDEN", message: "Vous n’avez pas accès à cet établissement." });
  if (!hasPermission(access.role, permission, access.permissions)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Votre rôle ne permet pas cette opération." });
  }
  await assertLicenseActive(organizationId);
  return access;
}

async function assertLicenseActive(organizationId: number) {
  try {
    await assertOrganizationLicense(organizationId);
  } catch (error) {
    const message = error instanceof Error ? error.message : "La licence de cet établissement ne peut pas être validée.";
    const code = error instanceof LicenseAccessDeniedError ? "FORBIDDEN" : "SERVICE_UNAVAILABLE";
    throw new TRPCError({ code, message });
  }
}

async function assertStoreOwner(userOpenId: string, organizationId: number) {
  const access = await getOrganizationAccess(userOpenId, organizationId);
  if (!access || access.role !== "owner") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Seul l’owner de ce magasin peut gérer les attributions de rôle." });
  }
  await assertLicenseActive(organizationId);
  return access;
}

const platformAdminProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== "admin") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Cette opération est réservée à l’administrateur global de NEXORA." });
  }
  return next({ ctx });
});

function isDuplicateEntry(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error
    && (error as { code?: string }).code === "ER_DUP_ENTRY";
}

async function assertLabPermission(userOpenId: string, organizationId: number, permission: Permission) {
  const access = await assertPermission(userOpenId, organizationId, permission);
  const activity = String(access.organization.activity ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (activity !== "medical-lab" && !activity.includes("laboratoire")) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Ce module est réservé au profil Laboratoire médical." });
  }
  return access;
}

async function assertClinicPermission(userOpenId: string, organizationId: number, permission: Permission) {
  const access = await assertPermission(userOpenId, organizationId, permission);
  const activity = String(access.organization.activity ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (!["health-clinic", "cabinet medical", "cabinet dentaire", "centre de soins", "centre medical"].includes(activity)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Ce module est réservé au profil Cabinet médical." });
  }
  return access;
}

const orgInput = z.object({ organizationId: z.number().int().positive() });
const paymentMethod = z.enum(["cash", "card", "transfer"]);
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "Date invalide.").optional();
const localEmail = z.string().trim().email().max(320);
const roleKeyInput = z.string().trim().min(1).max(64).regex(/^[a-zA-Z0-9_-]+$/).refine(value => value !== "owner");
const rolePermissionsInput = z.array(z.enum(permissionKeys)).max(permissionKeys.length)
  .refine(values => new Set(values).size === values.length, "Une permission ne peut être sélectionnée qu’une seule fois.")
  .refine(values => !values.includes("team:add"), "La permission d’ajout d’un membre est réservée à l’owner du magasin.");
const localSessionMs = 12 * 60 * 60 * 1000;

/** Revoke the same credential source that authenticateRequest accepted. */
async function revokeRequestSession(req: { headers?: { cookie?: string; authorization?: string } } | undefined) {
  const cookieToken = parseCookieHeader(req?.headers?.cookie ?? "")[COOKIE_NAME];
  const authorization = req?.headers?.authorization;
  const bearerToken = authorization?.startsWith("Bearer ") ? authorization.slice(7) : undefined;
  const token = cookieToken || bearerToken;
  if (!token) return;
  const session = await sdk.verifySession(token);
  if (session?.jti && session.exp) await revokeSession(session.jti, session.openId, new Date(session.exp * 1000));
}

export const appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    localAvailability: publicProcedure.query(() => isLocalAuthAvailable()),
    localLogin: publicProcedure.input(z.object({ email: localEmail, password: z.string().min(1).max(128) }))
      .mutation(async ({ ctx, input }) => {
        if (!(await isLocalAuthAvailable())) throw new TRPCError({ code: "UNAUTHORIZED", message: "E-mail ou mot de passe incorrect." });
        const emailNormalized = input.email.toLowerCase();
        const found = await getLocalCredentialByEmail(emailNormalized);
        if (!found) {
          await burnPasswordCheck(input.password);
          throw new TRPCError({ code: "UNAUTHORIZED", message: "E-mail ou mot de passe incorrect." });
        }
        const locked = Boolean(found.credential.lockedUntil && found.credential.lockedUntil.getTime() > Date.now());
        const valid = await verifyPassword(input.password, found.credential.passwordHash);
        if (locked || !valid) {
          if (!locked) await recordLocalLoginFailure(found.user.openId);
          throw new TRPCError({ code: "UNAUTHORIZED", message: "E-mail ou mot de passe incorrect." });
        }
        const user = await recordLocalLoginSuccess(found.user.openId);
        if (!user) throw new TRPCError({ code: "UNAUTHORIZED", message: "E-mail ou mot de passe incorrect." });
        const token = await sdk.createSessionToken(user.openId, { name: user.name ?? "", expiresInMs: localSessionMs, sessionVersion: found.credential.sessionVersion });
        ctx.res.cookie(COOKIE_NAME, token, { ...getSessionCookieOptions(ctx.req), maxAge: localSessionMs });
        return { success: true } as const;
      }),
    changeInitialPassword: publicProcedure.input(z.object({ password: z.string().min(12).max(128) }))
      .mutation(async ({ ctx, input }) => {
        if (!(await isLocalAuthAvailable())) throw new TRPCError({ code: "FORBIDDEN", message: "La connexion locale n’est pas activée." });
        if (!ctx.user || !ctx.user.mustChangePassword) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Aucun changement initial de mot de passe n’est requis." });
        }
        const sessionVersion = await updateInitialLocalPassword(ctx.user.openId, await hashPassword(input.password));
        if (sessionVersion === null) throw new TRPCError({ code: "FORBIDDEN", message: "Compte local introuvable." });
        // Incrementing the database version invalidates every other device, including tokens issued in the same second.
        const token = await sdk.createSessionToken(ctx.user.openId, { name: ctx.user.name ?? "", expiresInMs: localSessionMs, sessionVersion });
        ctx.res.cookie(COOKIE_NAME, token, { ...getSessionCookieOptions(ctx.req), maxAge: localSessionMs });
        return { success: true } as const;
      }),
    logout: publicProcedure.mutation(async ({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      try {
        await revokeRequestSession(ctx.req);
      } catch (error) {
        console.error("[Auth] Could not revoke session:", error instanceof Error ? error.message : error);
        throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "La session n’a pas pu être révoquée. Réessayez." });
      }
      return { success: true } as const;
    }),
  }),
  workspace: router({
    list: protectedProcedure.query(({ ctx }) => listOrganizations(ctx.user.openId)),
    create: protectedProcedure.input(z.object({ name: z.string().trim().min(2).max(160), activity: z.string().trim().min(2).max(80) }))
      .mutation(({ ctx, input }) => createOrganization(ctx.user.openId, input.name, input.activity)),
    update: protectedProcedure.input(orgInput.extend({
      name: z.string().trim().min(2).max(160).optional(), activity: z.string().trim().min(2).max(80).optional(),
      phone: z.string().max(40).optional(), address: z.string().max(1000).optional(),
      language: z.enum(["fr", "en", "ar"]).optional(), accentColor: z.string().regex(/^#[\da-fA-F]{6}$/).optional(),
      lowStockThreshold: z.number().int().min(0).max(10000).optional(),
    })).mutation(async ({ ctx, input }) => {
      await assertPermission(ctx.user.openId, input.organizationId, "settings:update");
      const { organizationId, ...values } = input;
      return updateOrganization(organizationId, values);
    }),
    members: protectedProcedure.input(orgInput).query(async ({ ctx, input }) => {
      await assertPermission(ctx.user.openId, input.organizationId, "team:read");
      return listMembers(input.organizationId);
    }),
    roles: protectedProcedure.input(orgInput).query(async ({ ctx, input }) => {
      await assertPermission(ctx.user.openId, input.organizationId, "team:read");
      const roles = await listOrganizationRoles(input.organizationId);
      return [{ roleKey: "owner", name: roleLabels.owner, permissions: rolePermissions.owner, isSystem: true, fixed: true }, ...roles];
    }),
    addMember: protectedProcedure.input(orgInput.extend({
      email: localEmail,
      role: roleKeyInput,
    })).mutation(async ({ ctx, input }) => {
      await assertStoreOwner(ctx.user.openId, input.organizationId);
      const result = await addExistingUserToOrganization(ctx.user.openId, input.organizationId, input.email, input.role);
      if (result.status === "not_found") throw new TRPCError({ code: "NOT_FOUND", message: "Aucun compte NEXORA inscrit ne correspond à cette adresse." });
      if (result.status === "ambiguous") throw new TRPCError({ code: "CONFLICT", message: "Plusieurs comptes correspondent à cette adresse; contactez le support." });
      if (result.status === "already_member") throw new TRPCError({ code: "CONFLICT", message: "Cette personne est déjà membre de l’établissement." });
      if (result.status === "forbidden") throw new TRPCError({ code: "FORBIDDEN", message: "Seul l’owner de ce magasin peut ajouter un membre." });
      if (result.status === "organization_not_found") throw new TRPCError({ code: "NOT_FOUND", message: "Établissement introuvable." });
      if (result.status === "invalid_role") throw new TRPCError({ code: "BAD_REQUEST", message: "Ce rôle n’existe pas dans cet établissement." });
      return { success: true } as const;
    }),
    updateMemberRole: protectedProcedure.input(orgInput.extend({ membershipId: z.number().int().positive(), role: roleKeyInput }))
      .mutation(async ({ ctx, input }) => {
        await assertStoreOwner(ctx.user.openId, input.organizationId);
        const result = await updateMemberRole(ctx.user.openId, input.organizationId, input.membershipId, input.role);
        if (result === "forbidden") throw new TRPCError({ code: "FORBIDDEN", message: "Seul l’owner de ce magasin peut changer un rôle." });
        if (result === "organization_not_found" || result === "not_found") throw new TRPCError({ code: "NOT_FOUND", message: "Membre ou établissement introuvable." });
        if (result === "protected_owner") throw new TRPCError({ code: "FORBIDDEN", message: "Le rôle owner ne peut pas être modifié depuis l’équipe." });
        if (result === "invalid_role") throw new TRPCError({ code: "BAD_REQUEST", message: "Ce rôle n’existe pas dans cet établissement." });
        return { success: true } as const;
      }),
    createLocalMember: protectedProcedure.input(orgInput.extend({
      name: z.string().trim().min(2).max(160),
      email: localEmail,
      password: z.string().min(12).max(128),
      role: roleKeyInput,
    })).mutation(async ({ ctx, input }) => {
      await assertStoreOwner(ctx.user.openId, input.organizationId);
      if (!(await isLocalAuthAvailable())) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Appliquez la migration locale avant de créer des comptes." });
      const email = input.email.trim();
      let result: "created" | "forbidden" | "organization_not_found" | "email_exists" | "invalid_role";
      try {
        result = await createLocalAccountForOrganization(ctx.user.openId, input.organizationId, {
          name: input.name,
          email,
          emailNormalized: email.toLowerCase(),
          passwordHash: await hashPassword(input.password),
          role: input.role,
        });
      } catch (error) {
        if (isDuplicateEntryError(error)) {
          throw new TRPCError({ code: "CONFLICT", message: "Cette adresse e-mail est déjà utilisée." });
        }
        throw error;
      }
      if (result === "forbidden") throw new TRPCError({ code: "FORBIDDEN", message: "Seul le propriétaire peut créer un compte membre." });
      if (result === "organization_not_found") throw new TRPCError({ code: "NOT_FOUND", message: "Établissement introuvable." });
      if (result === "email_exists") throw new TRPCError({ code: "CONFLICT", message: "Un compte NEXORA utilise déjà cette adresse e-mail." });
      if (result === "invalid_role") throw new TRPCError({ code: "BAD_REQUEST", message: "Ce rôle n’existe pas dans cet établissement." });
      return { success: true } as const;
    }),
  }),
  licenses: router({
    certificate: protectedProcedure.input(orgInput).query(async ({ ctx, input }) => {
      const access = await getOrganizationAccess(ctx.user.openId, input.organizationId);
      if (!access) throw new TRPCError({ code: "FORBIDDEN", message: "Vous n’avez pas accès à cet établissement." });
      return issueOfflineCertificate(input.organizationId);
    }),
  }),
  platform: router({
    licenses: router({
      list: platformAdminProcedure.query(() => listPlatformLicenses()),
      setEnforcement: platformAdminProcedure.input(z.object({ enabled: z.boolean() })).mutation(({ input }) => setLicenseEnforcementEnabled(input.enabled)),
      grantOrRenew: platformAdminProcedure.input(orgInput).mutation(async ({ ctx, input }) => {
        const result = await grantOrRenewOrganizationLicense(input.organizationId, ctx.user.openId);
        if (!result) throw new TRPCError({ code: "NOT_FOUND", message: "Établissement introuvable." });
        return result;
      }),
      suspend: platformAdminProcedure.input(orgInput).mutation(async ({ input }) => {
        const suspended = await suspendOrganizationLicense(input.organizationId);
        if (!suspended) throw new TRPCError({ code: "NOT_FOUND", message: "Aucune licence n’est enregistrée pour cet établissement." });
        return { success: true } as const;
      }),
    }),
    organizations: platformAdminProcedure.query(() => listPlatformOrganizations()),
    roles: router({
      list: platformAdminProcedure.input(orgInput).query(({ input }) => listOrganizationRoles(input.organizationId)),
      create: platformAdminProcedure.input(orgInput.extend({
        name: z.string().trim().min(2).max(80), permissions: rolePermissionsInput,
      })).mutation(async ({ input }) => {
        try {
          const result = await createOrganizationRole(input.organizationId, input.name, input.permissions);
          if (result.status === "organization_not_found") throw new TRPCError({ code: "NOT_FOUND", message: "Magasin introuvable." });
          return { success: true, roleKey: result.roleKey } as const;
        } catch (error) {
          if (isDuplicateEntry(error)) throw new TRPCError({ code: "CONFLICT", message: "Un rôle porte déjà ce nom dans ce magasin." });
          throw error;
        }
      }),
      update: platformAdminProcedure.input(orgInput.extend({
        role: roleKeyInput, name: z.string().trim().min(2).max(80), permissions: rolePermissionsInput,
      })).mutation(async ({ input }) => {
        try {
          const result = await updateOrganizationRole(input.organizationId, input.role, input.name, input.permissions);
          if (result === "not_found") throw new TRPCError({ code: "NOT_FOUND", message: "Rôle introuvable dans ce magasin." });
          return { success: true } as const;
        } catch (error) {
          if (isDuplicateEntry(error)) throw new TRPCError({ code: "CONFLICT", message: "Un rôle porte déjà ce nom dans ce magasin." });
          throw error;
        }
      }),
      delete: platformAdminProcedure.input(orgInput.extend({ role: roleKeyInput })).mutation(async ({ input }) => {
        const result = await deleteOrganizationRole(input.organizationId, input.role);
        if (result === "not_found") throw new TRPCError({ code: "NOT_FOUND", message: "Rôle introuvable dans ce magasin." });
        if (result === "in_use") throw new TRPCError({ code: "CONFLICT", message: "Ce rôle est encore attribué. Réaffectez d’abord ses membres." });
        return { success: true } as const;
      }),
    }),
    categories: router({
      list: platformAdminProcedure.input(orgInput).query(({ input }) => listOrganizationCategories(input.organizationId)),
      create: platformAdminProcedure.input(orgInput.extend({ name: z.string().trim().min(1).max(100) })).mutation(async ({ input }) => {
        try {
          const result = await createOrganizationCategory(input.organizationId, input.name);
          if (result.status === "organization_not_found") throw new TRPCError({ code: "NOT_FOUND", message: "Magasin introuvable." });
          return { success: true, id: result.id } as const;
        } catch (error) {
          if (isDuplicateEntry(error)) throw new TRPCError({ code: "CONFLICT", message: "Cette catégorie existe déjà dans ce magasin." });
          throw error;
        }
      }),
      rename: platformAdminProcedure.input(orgInput.extend({ categoryId: z.number().int().positive(), name: z.string().trim().min(1).max(100) }))
        .mutation(async ({ input }) => {
          try {
            const result = await renameOrganizationCategory(input.organizationId, input.categoryId, input.name);
            if (result === "not_found") throw new TRPCError({ code: "NOT_FOUND", message: "Catégorie introuvable dans ce magasin." });
            return { success: true } as const;
          } catch (error) {
            if (isDuplicateEntry(error)) throw new TRPCError({ code: "CONFLICT", message: "Cette catégorie existe déjà dans ce magasin." });
            throw error;
          }
        }),
      delete: platformAdminProcedure.input(orgInput.extend({ categoryId: z.number().int().positive() })).mutation(async ({ input }) => {
        const result = await deleteOrganizationCategory(input.organizationId, input.categoryId);
        if (result === "not_found") throw new TRPCError({ code: "NOT_FOUND", message: "Catégorie introuvable dans ce magasin." });
        if (result === "in_use") throw new TRPCError({ code: "CONFLICT", message: "Cette catégorie est encore utilisée par un produit." });
        return { success: true } as const;
      }),
    }),
  }),
  dashboard: protectedProcedure.input(orgInput).query(async ({ ctx, input }) => {
    const access = await assertPermission(ctx.user.openId, input.organizationId, "dashboard:read");
    return getDashboard(input.organizationId, access.organization.lowStockThreshold);
  }),
  customers: router({
    list: protectedProcedure.input(orgInput.extend({ search: z.string().max(120).optional() })).query(async ({ ctx, input }) => {
      await assertPermission(ctx.user.openId, input.organizationId, "customers:read");
      return listCustomers(input.organizationId, input.search ?? "");
    }),
    save: protectedProcedure.input(orgInput.extend({
      id: z.number().int().positive().optional(), name: z.string().trim().min(1).max(160),
      phone: z.string().max(40).optional(), email: z.string().email().max(320).or(z.literal("")).optional(),
      address: z.string().max(1000).optional(), note: z.string().max(2000).optional(),
    })).mutation(async ({ ctx, input }) => {
      await assertPermission(ctx.user.openId, input.organizationId, input.id ? "customers:update" : "customers:create");
      const { organizationId, ...values } = input;
      return saveCustomer(organizationId, values);
    }),
  }),
  products: router({
    list: protectedProcedure.input(orgInput.extend({ search: z.string().max(120).optional() })).query(async ({ ctx, input }) => {
      const access = await assertPermission(ctx.user.openId, input.organizationId, "products:read");
      const rows = await listProducts(input.organizationId, input.search ?? "");
      return canReadProductCost(access.role, access.permissions) ? rows : rows.map(({ cost: _cost, ...product }) => ({ ...product, cost: null }));
    }),
    categories: protectedProcedure.input(orgInput).query(async ({ ctx, input }) => {
      const access = await getOrganizationAccess(ctx.user.openId, input.organizationId);
      const canUseProductCategories = access && (["products:read", "products:create", "products:update"] as Permission[])
        .some(permission => hasPermission(access.role, permission, access.permissions));
      if (!canUseProductCategories) throw new TRPCError({ code: "FORBIDDEN", message: "Votre rôle ne permet pas d’utiliser les catégories de produits." });
      await assertLicenseActive(input.organizationId);
      return listOrganizationCategories(input.organizationId);
    }),
    save: protectedProcedure.input(orgInput.extend({
      id: z.number().int().positive().optional(), name: z.string().trim().min(1).max(180),
      sku: z.string().max(80).optional(), category: z.string().max(100).optional(), unit: z.string().min(1).max(24),
      price: z.string().regex(/^\d{1,11}(\.\d{1,2})?$/), cost: z.string().regex(/^\d{1,11}(\.\d{1,2})?$/),
      quantity: z.string().regex(/^\d{1,10}(\.\d{1,3})?$/), lowStockAt: z.string().regex(/^\d{1,10}(\.\d{1,3})?$/),
    })).mutation(async ({ ctx, input }) => {
      await assertPermission(ctx.user.openId, input.organizationId, input.id ? "products:update" : "products:create");
      const { organizationId, ...values } = input;
      const normalizedValues = { ...values, category: values.category?.trim() || undefined };
      try { return await saveProduct(organizationId, ctx.user.openId, normalizedValues); }
      catch (error) {
        if (error instanceof Error && error.message.includes("catégorie")) throw new TRPCError({ code: "BAD_REQUEST", message: error.message });
        throw error;
      }
    }),
  }),
  expenses: router({
    list: protectedProcedure.input(orgInput).query(async ({ ctx, input }) => {
      await assertPermission(ctx.user.openId, input.organizationId, "expenses:read");
      return listExpenses(input.organizationId);
    }),
    create: protectedProcedure.input(orgInput.extend({
      title: z.string().trim().min(1).max(180), category: z.string().trim().min(1).max(100),
      amount: z.string().regex(/^\d{1,11}(\.\d{1,2})?$/), paymentMethod, note: z.string().max(2000).optional(),
    })).mutation(async ({ ctx, input }) => {
      await assertPermission(ctx.user.openId, input.organizationId, "expenses:create");
      const { organizationId, ...values } = input;
      return createExpense(organizationId, ctx.user.openId, values);
    }),
  }),
  sales: router({
    list: protectedProcedure.input(orgInput).query(async ({ ctx, input }) => {
      await assertPermission(ctx.user.openId, input.organizationId, "sales:read");
      return listSales(input.organizationId);
    }),
    items: protectedProcedure.input(orgInput.extend({ saleId: z.number().int().positive() })).query(async ({ ctx, input }) => {
      await assertPermission(ctx.user.openId, input.organizationId, "sales:read");
      const rows = await getSaleItems(input.organizationId, input.saleId);
      if (!rows) throw new TRPCError({ code: "NOT_FOUND" });
      return rows;
    }),
    create: protectedProcedure.input(orgInput.extend({
      customerId: z.number().int().positive().optional(), paymentMethod: z.enum(["cash", "card", "transfer", "credit"]),
      items: z.array(z.object({ productId: z.number().int().positive(), quantity: z.string().regex(/^\d{1,10}(\.\d{1,3})?$/) })).min(1).max(100),
    })).mutation(async ({ ctx, input }) => {
      await assertPermission(ctx.user.openId, input.organizationId, "sales:create");
      const { organizationId, ...values } = input;
      try { return await createSale(organizationId, ctx.user.openId, values); }
      catch (error) { throw new TRPCError({ code: "BAD_REQUEST", message: publicErrorMessage(error, "Impossible d’enregistrer la vente.") }); }
    }),
  }),
  lab: router({
    workspace: protectedProcedure.input(orgInput).query(async ({ ctx, input }) => {
      const access = await assertLabPermission(ctx.user.openId, input.organizationId, "lab:access");
      return listLabWorkspace(input.organizationId, hasPermission(access.role, "lab:results:manage", access.permissions));
    }),
    createPatient: protectedProcedure.input(orgInput.extend({
      fullName: z.string().trim().min(1).max(160), phone: z.string().trim().max(40).optional(),
      birthDate: dateOnly,
    })).mutation(async ({ ctx, input }) => {
      await assertLabPermission(ctx.user.openId, input.organizationId, "lab:access");
      const { organizationId, ...values } = input;
      return createLabPatient(organizationId, values);
    }),
    createTest: protectedProcedure.input(orgInput.extend({
      code: z.string().trim().min(1).max(40), name: z.string().trim().min(1).max(160),
      sampleType: z.string().trim().min(1).max(80), unit: z.string().trim().max(40).optional(),
      referenceRange: z.string().trim().max(160).optional(), price: z.string().regex(/^\d{1,11}(\.\d{1,2})?$/),
    })).mutation(async ({ ctx, input }) => {
      await assertLabPermission(ctx.user.openId, input.organizationId, "lab:catalog:manage");
      const { organizationId, ...values } = input;
      try { return await createLabTest(organizationId, values); }
      catch (error) {
        if (isDuplicateEntryError(error)) throw new TRPCError({ code: "CONFLICT", message: "Le code d’analyse existe déjà." });
        throw error;
      }
    }),
    createRequest: protectedProcedure.input(orgInput.extend({
      patientId: z.number().int().positive(), prescriber: z.string().trim().max(160).optional(),
      priority: z.enum(["routine", "urgent"]), testIds: z.array(z.number().int().positive()).min(1).max(50).refine(ids => new Set(ids).size === ids.length),
    })).mutation(async ({ ctx, input }) => {
      await assertLabPermission(ctx.user.openId, input.organizationId, "lab:access");
      const { organizationId, ...values } = input;
      try { return await createLabRequest(organizationId, ctx.user.openId, values); }
      catch (error) { throw new TRPCError({ code: "BAD_REQUEST", message: publicErrorMessage(error, "Impossible d’enregistrer la demande.") }); }
    }),
    updateSample: protectedProcedure.input(orgInput.extend({
      sampleId: z.number().int().positive(), status: z.enum(["received", "processing", "rejected"]), note: z.string().trim().max(500).optional(), collectedAt: z.string().datetime({ offset: true }).optional(),
    })).mutation(async ({ ctx, input }) => {
      await assertLabPermission(ctx.user.openId, input.organizationId, "lab:access");
      if (input.status === "rejected" && !input.note) throw new TRPCError({ code: "BAD_REQUEST", message: "Une raison doit être saisie pour rejeter un échantillon." });
      try { return await updateLabSample(input.organizationId, input.sampleId, input.status, input.note, input.collectedAt); }
      catch (error) { throw new TRPCError({ code: "BAD_REQUEST", message: publicErrorMessage(error, "Impossible de mettre à jour le prélèvement.") }); }
    }),
    saveResult: protectedProcedure.input(orgInput.extend({ itemId: z.number().int().positive(), result: z.string().trim().min(1).max(4000) })).mutation(async ({ ctx, input }) => {
      await assertLabPermission(ctx.user.openId, input.organizationId, "lab:results:manage");
      try { return await saveLabResult(input.organizationId, ctx.user.openId, input.itemId, input.result); }
      catch (error) { throw new TRPCError({ code: "BAD_REQUEST", message: publicErrorMessage(error, "Impossible d’enregistrer le résultat.") }); }
    }),
    validateResult: protectedProcedure.input(orgInput.extend({ itemId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
      await assertLabPermission(ctx.user.openId, input.organizationId, "lab:results:manage");
      try { return await validateLabResult(input.organizationId, ctx.user.openId, input.itemId); }
      catch (error) { throw new TRPCError({ code: "BAD_REQUEST", message: publicErrorMessage(error, "Impossible de valider le résultat.") }); }
    }),
    recordPayment: protectedProcedure.input(orgInput.extend({
      requestId: z.number().int().positive(), amount: z.string().regex(/^\d{1,11}(\.\d{1,2})?$/), paymentMethod,
    })).mutation(async ({ ctx, input }) => {
      await assertLabPermission(ctx.user.openId, input.organizationId, "lab:payments:create");
      try { return await createLabPayment(input.organizationId, ctx.user.openId, input.requestId, input.amount, input.paymentMethod); }
      catch (error) { throw new TRPCError({ code: "BAD_REQUEST", message: publicErrorMessage(error, "Impossible d’enregistrer le paiement.") }); }
    }),
  }),
  clinic: router({
    workspace: protectedProcedure.input(orgInput).query(async ({ ctx, input }) => {
      const access = await assertClinicPermission(ctx.user.openId, input.organizationId, "clinic:access");
      return listClinicWorkspace(input.organizationId, hasPermission(access.role, "clinic:consultations:manage", access.permissions));
    }),
    clinicalRecords: protectedProcedure.input(orgInput).query(async ({ ctx, input }) => {
      await assertClinicPermission(ctx.user.openId, input.organizationId, "clinic:history:read");
      return listClinicClinicalRecords(input.organizationId);
    }),
    createPatient: protectedProcedure.input(orgInput.extend({
      fullName: z.string().trim().min(1).max(160), phone: z.string().trim().max(40).optional(),
      birthDate: dateOnly,
    })).mutation(async ({ ctx, input }) => {
      await assertClinicPermission(ctx.user.openId, input.organizationId, "clinic:access");
      const { organizationId, ...values } = input;
      try { return await createClinicPatient(organizationId, values); }
      catch (error) { throw new TRPCError({ code: "BAD_REQUEST", message: publicErrorMessage(error, "Impossible d’ajouter le patient.") }); }
    }),
    createAppointment: protectedProcedure.input(orgInput.extend({
      patientId: z.number().int().positive(), practitioner: z.string().trim().max(160).optional(),
      appointmentType: z.string().trim().min(1).max(120), scheduledAt: z.string().datetime({ offset: true }),
    })).mutation(async ({ ctx, input }) => {
      await assertClinicPermission(ctx.user.openId, input.organizationId, "clinic:access");
      const { organizationId, ...values } = input;
      try { return await createClinicAppointment(organizationId, ctx.user.openId, values); }
      catch (error) { throw new TRPCError({ code: "BAD_REQUEST", message: publicErrorMessage(error, "Impossible de créer le rendez-vous.") }); }
    }),
    updateAppointment: protectedProcedure.input(orgInput.extend({
      appointmentId: z.number().int().positive(), status: z.enum(["confirmed", "arrived", "cancelled", "completed"]),
    })).mutation(async ({ ctx, input }) => {
      await assertClinicPermission(ctx.user.openId, input.organizationId, "clinic:access");
      try { return await updateClinicAppointment(input.organizationId, input.appointmentId, input.status); }
      catch (error) { throw new TRPCError({ code: "BAD_REQUEST", message: publicErrorMessage(error, "Impossible de mettre à jour le rendez-vous.") }); }
    }),
    createConsultation: protectedProcedure.input(orgInput.extend({
      patientId: z.number().int().positive(), appointmentId: z.number().int().positive().optional(),
      practitioner: z.string().trim().max(160).optional(), consultationType: z.string().trim().min(1).max(120),
      notes: z.string().trim().min(1).max(10000),
    })).mutation(async ({ ctx, input }) => {
      await assertClinicPermission(ctx.user.openId, input.organizationId, "clinic:consultations:manage");
      const { organizationId, ...values } = input;
      try { return await createClinicConsultation(organizationId, ctx.user.openId, values); }
      catch (error) { throw new TRPCError({ code: "BAD_REQUEST", message: publicErrorMessage(error, "Impossible d’enregistrer la consultation.") }); }
    }),
    createPrescription: protectedProcedure.input(orgInput.extend({
      patientId: z.number().int().positive(), practitioner: z.string().trim().max(160).optional(), notes: z.string().trim().max(5000).optional(),
      items: z.array(z.object({ medicineCode: z.string().max(100).optional(), medicineLabel: z.string().trim().min(1).max(500), dosage: z.string().trim().max(300).optional(), route: z.string().trim().max(120).optional(), frequency: z.string().trim().max(300).optional(), duration: z.string().trim().max(160).optional(), instructions: z.string().trim().max(2000).optional() })).min(1).max(30),
    })).mutation(async ({ ctx, input }) => {
      await assertClinicPermission(ctx.user.openId, input.organizationId, "clinic:prescriptions:manage");
      const { organizationId, ...values } = input;
      try { return await createClinicPrescription(organizationId, ctx.user.openId, values); }
      catch (error) { throw new TRPCError({ code: "BAD_REQUEST", message: publicErrorMessage(error, "Impossible d’enregistrer l’ordonnance.") }); }
    }),
    updatePrescription: protectedProcedure.input(orgInput.extend({
      prescriptionId: z.number().int().positive(), practitioner: z.string().trim().max(160).optional(), notes: z.string().trim().max(5000).optional(),
      items: z.array(z.object({ medicineCode: z.string().max(100).optional(), medicineLabel: z.string().trim().min(1).max(500), dosage: z.string().trim().max(300).optional(), route: z.string().trim().max(120).optional(), frequency: z.string().trim().max(300).optional(), duration: z.string().trim().max(160).optional(), instructions: z.string().trim().max(2000).optional() })).min(1).max(30),
    })).mutation(async ({ ctx, input }) => {
      await assertClinicPermission(ctx.user.openId, input.organizationId, "clinic:prescriptions:manage");
      const { organizationId, prescriptionId, ...values } = input;
      try { return await updateClinicPrescription(organizationId, prescriptionId, ctx.user.openId, values); }
      catch (error) { throw new TRPCError({ code: "BAD_REQUEST", message: publicErrorMessage(error, "Impossible de modifier l’ordonnance.") }); }
    }),
    createLabRequests: protectedProcedure.input(orgInput.extend({
      patientId: z.number().int().positive(), practitioner: z.string().trim().max(160).optional(), analyses: z.array(z.string().trim().min(1).max(240)).min(1).max(30), instructions: z.string().trim().max(2000).optional(),
    })).mutation(async ({ ctx, input }) => {
      await assertClinicPermission(ctx.user.openId, input.organizationId, "clinic:prescriptions:manage");
      const { organizationId, ...values } = input;
      try { return await createClinicLabRequests(organizationId, ctx.user.openId, values); }
      catch (error) { throw new TRPCError({ code: "BAD_REQUEST", message: publicErrorMessage(error, "Impossible d’enregistrer les analyses.") }); }
    }),
  }),
});
export type AppRouter = typeof appRouter;
