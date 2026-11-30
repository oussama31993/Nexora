export const organizationRoles = ["owner", "manager", "cashier", "viewer"] as const;
export type OrganizationRole = (typeof organizationRoles)[number];

export const permissionKeys = [
  "dashboard:read",
  "customers:read",
  "customers:create",
  "customers:update",
  "products:read",
  "products:readCost",
  "products:create",
  "products:update",
  "sales:read",
  "sales:create",
  "expenses:read",
  "expenses:create",
  "team:read",
  "team:add",
  "settings:update",
  "lab:access",
  "lab:catalog:manage",
  "lab:results:manage",
  "lab:payments:create",
  "clinic:access",
  "clinic:consultations:manage",
  "clinic:prescriptions:manage",
  "clinic:history:read",
] as const;
export type Permission = (typeof permissionKeys)[number];

const ownerManager: readonly Permission[] = permissionKeys.filter(permission => permission !== "team:add");
const owner: readonly Permission[] = [...ownerManager, "team:add"];
const cashier: readonly Permission[] = [
  "customers:read", "customers:create", "products:read", "sales:read", "sales:create",
  "lab:access", "lab:payments:create", "clinic:access",
];
const viewer: readonly Permission[] = ["customers:read", "products:read"];

export const rolePermissions: Record<OrganizationRole, readonly Permission[]> = {
  owner,
  manager: ownerManager,
  cashier,
  viewer,
};

export function hasPermission(role: string, permission: Permission, customPermissions?: readonly Permission[]): boolean {
  if (role === "owner") return rolePermissions.owner.includes(permission);
  if (customPermissions !== undefined) return customPermissions.includes(permission);
  return organizationRoles.includes(role as OrganizationRole)
    && rolePermissions[role as OrganizationRole].includes(permission);
}

export function canReadProductCost(role: string, customPermissions?: readonly Permission[]): boolean {
  return hasPermission(role, "products:readCost", customPermissions);
}

export const roleLabels: Record<OrganizationRole, string> = {
  owner: "Propriétaire",
  manager: "Responsable",
  cashier: "Caissier·ère",
  viewer: "Consultation",
};

export const permissionMatrixRows: { label: string; permissions?: readonly Permission[]; limited?: boolean }[] = [
  { label: "Cabinet médical · patients et rendez-vous", permissions: ["clinic:access"] },
  { label: "Cabinet médical · consultations et notes cliniques", permissions: ["clinic:consultations:manage"] },
  { label: "Cabinet médical · ordonnances, analyses prescrites et dossier de soins", permissions: ["clinic:prescriptions:manage", "clinic:history:read"] },
  { label: "Laboratoire · accueil, patients, demandes et échantillons", permissions: ["lab:access"] },
  { label: "Laboratoire · catalogue d’analyses", permissions: ["lab:catalog:manage"] },
  { label: "Laboratoire · voir, saisir et valider les résultats", permissions: ["lab:results:manage"] },
  { label: "Laboratoire · enregistrer un paiement et imprimer le reçu", permissions: ["lab:payments:create"] },
  { label: "Tableau de bord financier", permissions: ["dashboard:read"] },
  { label: "Clients · consulter", permissions: ["customers:read"] },
  { label: "Clients · créer", permissions: ["customers:create"] },
  { label: "Clients · modifier", permissions: ["customers:update"] },
  { label: "Produits et stock · consulter", permissions: ["products:read"], limited: true },
  { label: "Coût / prix d’achat", permissions: ["products:readCost"] },
  { label: "Produits · créer", permissions: ["products:create"] },
  { label: "Produits · modifier", permissions: ["products:update"] },
  { label: "Ventes · consulter les tickets", permissions: ["sales:read"] },
  { label: "Ventes · enregistrer", permissions: ["sales:create"] },
  { label: "Dépenses · consulter", permissions: ["expenses:read"] },
  { label: "Dépenses · créer", permissions: ["expenses:create"] },
  { label: "Équipe · consulter les membres", permissions: ["team:read"] },
  { label: "Équipe · ajouter un membre", permissions: ["team:add"] },
  { label: "Paramètres de l’établissement", permissions: ["settings:update"] },
  { label: "Inviter par e-mail / retirer / changer un rôle", limited: true },
];
