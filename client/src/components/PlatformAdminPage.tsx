import { useEffect, useState, type FormEvent } from "react";
import { Building2, Check, LockKeyhole, Plus, Save, ShieldCheck, Trash2, X, CalendarDays } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { permissionKeys, type Permission } from "@shared/rbac";

const permissionNames: Record<Permission, string> = {
  "dashboard:read": "Tableau de bord · consulter",
  "customers:read": "Clients · consulter",
  "customers:create": "Clients · créer",
  "customers:update": "Clients · modifier",
  "products:read": "Produits · consulter",
  "products:readCost": "Produits · voir le prix d’achat",
  "products:create": "Produits · créer",
  "products:update": "Produits · modifier",
  "sales:read": "Ventes · consulter",
  "sales:create": "Ventes · enregistrer",
  "expenses:read": "Dépenses · consulter",
  "expenses:create": "Dépenses · créer",
  "team:read": "Équipe · consulter les membres",
  "team:add": "Équipe · ajouter un membre",
  "settings:update": "Paramètres · modifier",
  "lab:access": "Laboratoire · accès et demandes",
  "lab:catalog:manage": "Laboratoire · gérer le catalogue",
  "lab:results:manage": "Laboratoire · gérer les résultats",
  "lab:payments:create": "Laboratoire · enregistrer les paiements",
  "clinic:access": "Cabinet médical · accès aux patients",
  "clinic:consultations:manage": "Cabinet médical · gérer les consultations",
  "clinic:prescriptions:manage": "Cabinet médical · gérer ordonnances et analyses prescrites",
  "clinic:history:read": "Cabinet médical · lire les dossiers de soins",
};
const permissionGroups: { title: string; permissions: Permission[] }[] = [
  { title: "Vue d’ensemble", permissions: ["dashboard:read"] },
  { title: "Clients", permissions: ["customers:read", "customers:create", "customers:update"] },
  { title: "Produits et stock", permissions: ["products:read", "products:readCost", "products:create", "products:update"] },
  { title: "Ventes et dépenses", permissions: ["sales:read", "sales:create", "expenses:read", "expenses:create"] },
  { title: "Équipe et paramètres", permissions: ["team:read", "settings:update"] },
  { title: "Laboratoire", permissions: ["lab:access", "lab:catalog:manage", "lab:results:manage", "lab:payments:create"] },
  { title: "Cabinet médical", permissions: ["clinic:access", "clinic:consultations:manage", "clinic:prescriptions:manage", "clinic:history:read"] },
];

export function PlatformAdminPage({ standalone = false, userLabel, onLogout }: { standalone?: boolean; userLabel?: string; onLogout?: () => void }) {
  const utils = trpc.useUtils();
  const organizationsQ = trpc.platform.organizations.useQuery();
  const licensesQ = trpc.platform.licenses.list.useQuery();
  const refreshLicenses = async () => { await licensesQ.refetch(); };
  const enforcementMutation = trpc.platform.licenses.setEnforcement.useMutation({ onSuccess: async ({ enabled }) => { toast.success(enabled ? "Le contrôle annuel des licences est activé." : "Le contrôle annuel des licences est désactivé."); await refreshLicenses(); }, onError: error => toast.error(error.message) });
  const grantLicense = trpc.platform.licenses.grantOrRenew.useMutation({ onSuccess: async () => { toast.success("Licence annuelle activée ou renouvelée pour un an."); await refreshLicenses(); }, onError: error => toast.error(error.message) });
  const suspendLicense = trpc.platform.licenses.suspend.useMutation({ onSuccess: async () => { toast.success("Licence suspendue. Le serveur refusera immédiatement les opérations si l’application des licences est active."); await refreshLicenses(); }, onError: error => toast.error(error.message) });
  const organizations = organizationsQ.data ?? [];
  const [organizationId, setOrganizationId] = useState<number | undefined>();
  useEffect(() => {
    if (organizations.length && (!organizationId || !organizations.some(item => item.id === organizationId))) setOrganizationId(organizations[0].id);
    if (!organizations.length) setOrganizationId(undefined);
  }, [organizations, organizationId]);
  const org = organizations.find(item => item.id === organizationId);
  const licenseSettings = licensesQ.data;
  const selectedLicense = licenseSettings?.organizations.find(item => item.organizationId === organizationId);
  const rolesQ = trpc.platform.roles.list.useQuery({ organizationId: organizationId ?? 0 }, { enabled: !!organizationId });
  const categoriesQ = trpc.platform.categories.list.useQuery({ organizationId: organizationId ?? 0 }, { enabled: !!organizationId });
  const [selectedRoleKey, setSelectedRoleKey] = useState<string | null>(null);
  const [isCreatingRole, setIsCreatingRole] = useState(false);
  const [roleName, setRoleName] = useState("");
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [newCategory, setNewCategory] = useState("");
  const [categoryNames, setCategoryNames] = useState<Record<number, string>>({});
  const roles = rolesQ.data ?? [];
  const categories = categoriesQ.data ?? [];

  useEffect(() => {
    if (!roles.length) { if (!isCreatingRole) { setSelectedRoleKey(null); setRoleName(""); setPermissions([]); } return; }
    if (isCreatingRole) return;
    if (selectedRoleKey && roles.some(role => role.roleKey === selectedRoleKey)) return;
    const first = roles[0];
    setSelectedRoleKey(first.roleKey); setRoleName(first.name); setPermissions([...first.permissions]);
  }, [roles, selectedRoleKey, isCreatingRole]);

  const refreshRoles = async () => { await utils.platform.roles.list.invalidate({ organizationId: organizationId ?? 0 }); };
  const refreshCategories = async () => { await utils.platform.categories.list.invalidate({ organizationId: organizationId ?? 0 }); };
  const createRole = trpc.platform.roles.create.useMutation({ onSuccess: async result => { toast.success("Rôle créé pour ce magasin."); setIsCreatingRole(false); setSelectedRoleKey(result.roleKey); await refreshRoles(); }, onError: error => toast.error(error.message) });
  const updateRole = trpc.platform.roles.update.useMutation({ onSuccess: async () => { toast.success("Rôle mis à jour."); await refreshRoles(); }, onError: error => toast.error(error.message) });
  const deleteRole = trpc.platform.roles.delete.useMutation({ onSuccess: async () => { toast.success("Rôle supprimé."); setIsCreatingRole(false); setSelectedRoleKey(null); await refreshRoles(); }, onError: error => toast.error(error.message) });
  const createCategory = trpc.platform.categories.create.useMutation({ onSuccess: async () => { toast.success("Catégorie ajoutée."); setNewCategory(""); await refreshCategories(); }, onError: error => toast.error(error.message) });
  const renameCategory = trpc.platform.categories.rename.useMutation({ onSuccess: async () => { toast.success("Catégorie mise à jour."); await Promise.all([refreshCategories(), utils.products.list.invalidate()]); }, onError: error => toast.error(error.message) });
  const deleteCategory = trpc.platform.categories.delete.useMutation({ onSuccess: async () => { toast.success("Catégorie supprimée."); await refreshCategories(); }, onError: error => toast.error(error.message) });

  const chooseRole = (roleKey: string) => {
    const chosen = roles.find(role => role.roleKey === roleKey);
    if (!chosen) return;
    setIsCreatingRole(false); setSelectedRoleKey(chosen.roleKey); setRoleName(chosen.name); setPermissions([...chosen.permissions]);
  };
  const startNewRole = () => { setIsCreatingRole(true); setSelectedRoleKey(null); setRoleName(""); setPermissions([]); };
  const togglePermission = (permission: Permission) => setPermissions(current => current.includes(permission) ? current.filter(value => value !== permission) : [...current, permission]);
  const submitRole = (event: FormEvent) => {
    event.preventDefault();
    if (!organizationId) return;
    if (selectedRoleKey) updateRole.mutate({ organizationId, role: selectedRoleKey, name: roleName, permissions });
    else createRole.mutate({ organizationId, name: roleName, permissions });
  };
  const submitCategory = (event: FormEvent) => { event.preventDefault(); if (organizationId) createCategory.mutate({ organizationId, name: newCategory }); };
  const setCategoryName = (id: number, name: string) => setCategoryNames(current => ({ ...current, [id]: name }));

  const content = <>
    <div className="nx-platform-heading"><div><span className="nx-eyebrow">NEXORA · CONTRÔLE GLOBAL</span><h1>Administration de la plateforme</h1><p>Définissez les rôles, leurs permissions et les catégories du magasin. Les owners locaux ne peuvent qu’attribuer les rôles existants.</p></div><ShieldCheck size={22}/></div>
    <div className="nx-context-filters nx-admin-store-picker"><label>Magasin à administrer<select value={organizationId ?? ""} onChange={event => setOrganizationId(Number(event.target.value) || undefined)} disabled={organizationsQ.isLoading || !organizations.length}><option value="">{organizationsQ.isLoading ? "Chargement…" : "Sélectionner un magasin"}</option>{organizations.map(item => <option key={item.id} value={item.id}>{item.name} · {item.activity}</option>)}</select></label>{org&&<span><Building2 size={14}/>{org.name}</span>}</div>
    <section className="nx-panel nx-admin-license-panel">
      <div className="nx-panel-title"><div><span className="nx-eyebrow">PARAMÈTRES GLOBAUX · ACTIVATION</span><h2>Abonnement annuel</h2></div><CalendarDays size={18}/></div>
      <p className="nx-admin-intro">Une licence par établissement. L’activation et le renouvellement sont manuels; aucune facturation automatique n’est lancée.</p>
      <div className="nx-admin-role-toolbar">
        <div><strong>Contrôle global des abonnements</strong><p className="nx-admin-intro">État serveur : {licenseSettings?.enforcementEnabled ? "activé — les établissements sans licence valide sont bloqués" : "désactivé — les licences ne bloquent pas encore les opérations"}.</p></div>
        <button type="button" aria-pressed={licenseSettings?.enforcementEnabled ?? false} className={licenseSettings?.enforcementEnabled ? "nx-secondary" : "nx-primary"} disabled={!licenseSettings || enforcementMutation.isPending || (!licenseSettings.enforcementEnabled && !licenseSettings.signingKeyConfigured)} onClick={() => {
          if (!licenseSettings) return;
          const enabled = !licenseSettings.enforcementEnabled;
          const message = enabled
            ? "Activer l’application des licences bloquera côté serveur chaque établissement sans licence active. Confirmez-vous?"
            : "Désactiver le contrôle autorisera à nouveau les opérations métier des établissements sans licence valide. Confirmez-vous?";
          if (window.confirm(message)) enforcementMutation.mutate({ enabled });
        }}>{enforcementMutation.isPending ? "Mise à jour…" : licenseSettings?.enforcementEnabled ? "Désactiver le système" : "Activer le système"}</button>
      </div>
      {!licenseSettings?.signingKeyConfigured && <div className="nx-callout nx-admin-boundary"><LockKeyhole size={17}/><p>La clé serveur Ed25519 n’est pas configurée. Les justificatifs hors ligne ne peuvent pas encore être émis; l’enforcement ne pourra pas être activé tant que la clé n’est pas fournie via les secrets du projet.</p></div>}
      {licensesQ.error && <p role="alert" className="nx-admin-loading">Vérifiez que les migrations 0011 et 0012 des licences et clés étrangères ont été appliquées, puis rechargez la page.</p>}
      {organizationId && <div className="nx-license-selected">
        <div><strong>{org?.name ?? "Établissement sélectionné"}</strong><span>{selectedLicense?.licenseStatus === "active" ? "Active" : selectedLicense?.licenseStatus === "suspended" ? "Suspendue" : "Aucune licence"}{selectedLicense?.expiresAt ? ` · échéance ${new Date(selectedLicense.expiresAt).toLocaleDateString("fr-DZ")}` : ""}</span></div>
        <div className="nx-form-actions"><button type="button" className="nx-primary" disabled={!licenseSettings || grantLicense.isPending} onClick={() => grantLicense.mutate({ organizationId })}>{selectedLicense?.expiresAt ? "Renouveler / réactiver pour un an" : "Activer pour un an"}</button>{selectedLicense?.licenseStatus === "active" && <button type="button" className="nx-danger-button" disabled={suspendLicense.isPending} onClick={() => { if (window.confirm(`Suspendre la licence de « ${org?.name ?? "cet établissement"} » ?`)) suspendLicense.mutate({ organizationId }); }}>Suspendre</button>}</div>
      </div>}
      <div className="nx-callout nx-admin-boundary"><LockKeyhole size={17}/><p>Le cache signé peut valider la licence sans réseau pendant 30 jours au maximum, puis une reconnexion est requise. Cette preuve ne met ni l’application ni les données en cache : les opérations NEXORA dépendantes du serveur restent indisponibles hors connexion. Une suspension est effective au prochain accès réseau; un appareil déconnecté peut conserver son justificatif jusqu’à son échéance.</p></div>
    </section>
    {!organizationsQ.isLoading && !organizations.length && <div className="nx-panel nx-admin-empty"><Building2 size={22}/><strong>Aucun magasin n’est encore créé.</strong><p>La console est prête; les rôles et catégories apparaîtront après la création d’un magasin.</p></div>}
    {organizationId && <div className="nx-admin-grid">
      <section className="nx-panel nx-admin-role-panel">
        <div className="nx-panel-title"><div><span className="nx-eyebrow">DÉFINITIONS · MAGASIN</span><h2>Rôles et permissions</h2></div><LockKeyhole size={18}/></div>
        <p className="nx-admin-intro">Chaque magasin possède son propre catalogue. Le rôle Propriétaire est réservé et protégé; les autres rôles sont configurables ici.</p>
        <div className="nx-admin-role-toolbar"><label className="nx-field"><span>Rôle sélectionné</span><select value={selectedRoleKey ?? ""} onChange={event => event.target.value ? chooseRole(event.target.value) : startNewRole()}><option value="">Nouveau rôle…</option>{roles.map(item => <option key={item.roleKey} value={item.roleKey}>{item.name}</option>)}</select></label><button type="button" className="nx-secondary" onClick={startNewRole}><Plus size={15}/>Nouveau rôle</button></div>
        <form className="nx-form nx-admin-role-form" onSubmit={submitRole}>
          <label className="nx-field"><span>Nom du rôle</span><input required minLength={2} maxLength={80} value={roleName} onChange={event => setRoleName(event.target.value)} placeholder="Ex. Pharmacien·ne" disabled={selectedRoleKey === "owner"}/></label>
          <div className="nx-admin-groups">{permissionGroups.map(group => <fieldset className="nx-admin-permission-group" key={group.title}><legend>{group.title}</legend>{group.permissions.map(permission => <label key={permission}><input type="checkbox" checked={permissions.includes(permission)} onChange={() => togglePermission(permission)} disabled={selectedRoleKey === "owner"}/><span>{permissionNames[permission]}</span></label>)}</fieldset>)}</div>
          <div className="nx-form-actions"><button type="submit" className="nx-primary" disabled={!organizationId || selectedRoleKey === "owner" || !roleName.trim() || createRole.isPending || updateRole.isPending}><Save size={15}/>{selectedRoleKey ? "Enregistrer le rôle" : "Créer le rôle"}</button>{selectedRoleKey && selectedRoleKey !== "owner" && <button type="button" className="nx-danger-button" disabled={deleteRole.isPending} onClick={() => { if (window.confirm("Supprimer ce rôle ? Il doit d’abord ne plus être attribué à aucun membre.")) deleteRole.mutate({ organizationId, role: selectedRoleKey }); }}><Trash2 size={15}/>Supprimer</button>}</div>
        </form>
        {rolesQ.isLoading&&<p className="nx-admin-loading">Chargement des rôles…</p>}
      </section>
      <section className="nx-panel nx-admin-category-panel">
        <div className="nx-panel-title"><div><span className="nx-eyebrow">CATALOGUE · MAGASIN</span><h2>Catégories de produits</h2></div><Building2 size={18}/></div>
        <p className="nx-admin-intro">Les utilisateurs choisissent une catégorie existante lors de la création d’un produit. Renommer une catégorie met aussi à jour les produits qui l’utilisent.</p>
        <form className="nx-admin-category-create" onSubmit={submitCategory}><label className="nx-field"><span>Nouvelle catégorie</span><input required minLength={1} maxLength={100} value={newCategory} onChange={event => setNewCategory(event.target.value)} placeholder="Ex. Médicaments"/></label><button className="nx-primary" type="submit" disabled={!newCategory.trim() || createCategory.isPending}><Plus size={15}/>Ajouter</button></form>
        {categoriesQ.isLoading ? <p className="nx-admin-loading">Chargement des catégories…</p> : categories.length ? <div className="nx-admin-category-list">{categories.map(category => { const value = categoryNames[category.id] ?? category.name; return <div className="nx-admin-category-row" key={category.id}><input aria-label={`Nom de la catégorie ${category.name}`} value={value} maxLength={100} onChange={event => setCategoryName(category.id, event.target.value)}/><button type="button" className="nx-icon-button" title="Enregistrer" aria-label={`Enregistrer ${category.name}`} disabled={!value.trim() || value.trim() === category.name || renameCategory.isPending} onClick={() => renameCategory.mutate({ organizationId, categoryId: category.id, name: value.trim() })}><Check size={16}/></button><button type="button" className="nx-icon-button nx-delete-icon" title="Supprimer" aria-label={`Supprimer ${category.name}`} disabled={deleteCategory.isPending} onClick={() => { if (window.confirm(`Supprimer la catégorie « ${category.name} » ?`)) deleteCategory.mutate({ organizationId, categoryId: category.id }); }}><X size={16}/></button></div>; })}</div> : <div className="nx-admin-empty-inline">Aucune catégorie définie pour ce magasin.</div>}
      </section>
    </div>}
    <div className="nx-callout nx-admin-boundary"><LockKeyhole size={17}/><p>Le contrôle d’accès est aussi appliqué côté serveur. L’admin global est identifié par <code>users.role = admin</code>; le propriétaire local par <code>memberships.role = owner</code>. Ces responsabilités sont distinctes.</p></div>
  </>;

  if (!standalone) return <div className="nx-platform-admin">{content}</div>;
  return <main className="nx-admin-standalone"><header><div className="nx-onboard-brand"><div className="nx-mark">N</div><span>NEXORA</span></div><div><span>{userLabel}</span>{onLogout&&<button type="button" className="nx-secondary" onClick={onLogout}>Se déconnecter</button>}</div></header><div className="nx-admin-standalone-content">{content}</div></main>;
}
