import { Check, LockKeyhole, X } from "lucide-react";
import { hasPermission, permissionMatrixRows, type Permission } from "@shared/rbac";

type RoleColumn = { roleKey: string; name: string; permissions: readonly Permission[]; fixed?: boolean };

function status(row: (typeof permissionMatrixRows)[number], role: RoleColumn) {
  const granted = row.permissions?.every(permission => hasPermission(role.roleKey, permission, role.permissions)) ?? false;
  if (!granted) return { label: "Non", icon: X, className: "denied" };
  if (row.limited && !hasPermission(role.roleKey, "products:readCost", role.permissions)) {
    return { label: "Partiel", icon: LockKeyhole, className: "limited" };
  }
  return { label: "Oui", icon: Check, className: "allowed" };
}

export function PermissionMatrix({ roles }: { roles: RoleColumn[] }) {
  return <section className="nx-panel nx-permission-panel">
    <div className="nx-panel-title">
      <div><span className="nx-eyebrow">ACCÈS · CE MAGASIN</span><h2>Rôles et permissions</h2></div>
      <LockKeyhole size={18}/>
    </div>
    <p className="nx-permission-intro">Les permissions affichées sont celles actuellement configurées pour les rôles de ce magasin. L’admin global définit les rôles; l’owner local peut attribuer un rôle existant aux membres.</p>
    <div className="nx-table-wrap nx-permission-table-wrap">
      <table className="nx-permission-table">
        <thead><tr><th>Fonction</th>{roles.map(role => <th key={role.roleKey}>{role.name}</th>)}</tr></thead>
        <tbody>{permissionMatrixRows.map(row => <tr key={row.label}>
          <td>{row.label}</td>
          {roles.map(role => {
            const value = status(row, role);
            const Icon = value.icon;
            return <td key={role.roleKey}><span className={`nx-permission-state ${value.className}`}><Icon size={13}/>{value.label}</span></td>;
          })}
        </tr>)}</tbody>
      </table>
    </div>
    <div className="nx-callout nx-permission-note"><LockKeyhole size={17}/><p>Seul l’admin global peut modifier les définitions et permissions. L’owner peut uniquement choisir un rôle existant de son magasin; le rôle owner reste protégé. Toutes les actions sensibles restent contrôlées côté serveur.</p></div>
  </section>;
}
