import { Check, LockKeyhole, X } from "lucide-react";
import { hasPermission, organizationRoles, permissionMatrixRows, roleLabels, type OrganizationRole } from "@shared/rbac";

function status(row: (typeof permissionMatrixRows)[number], role: OrganizationRole) {
  const granted = row.permissions?.every(permission => hasPermission(role, permission)) ?? false;
  if (!granted) return { label: "Non", icon: X, className: "denied" };
  if (row.limited && !hasPermission(role, "products:readCost")) {
    return { label: "Partiel", icon: LockKeyhole, className: "limited" };
  }
  return { label: "Oui", icon: Check, className: "allowed" };
}

export function PermissionMatrix() {
  return <section className="nx-panel nx-permission-panel">
    <div className="nx-panel-title">
      <div><span className="nx-eyebrow">ACCÈS · POLITIQUE ACTIVE</span><h2>Rôles et permissions</h2></div>
      <LockKeyhole size={18}/>
    </div>
    <p className="nx-permission-intro">Matrice indicative des droits appliqués côté serveur pour les rôles de cet établissement. Elle décrit une politique fixe : les droits individuels ne sont pas éditables ici.</p>
    <div className="nx-table-wrap nx-permission-table-wrap">
      <table className="nx-permission-table">
        <thead><tr><th>Fonction</th>{organizationRoles.map(role => <th key={role}>{roleLabels[role]}</th>)}</tr></thead>
        <tbody>{permissionMatrixRows.map(row => <tr key={row.label}>
          <td>{row.label}</td>
          {organizationRoles.map(role => {
            const value = status(row, role);
            const Icon = value.icon;
            return <td key={role}><span className={`nx-permission-state ${value.className}`}><Icon size={13}/>{value.label}</span></td>;
          })}
        </tr>)}</tbody>
      </table>
    </div>
    <div className="nx-callout nx-permission-note"><LockKeyhole size={17}/><p>Invitations, changement de rôle et suppressions ne sont pas disponibles. Le dossier laboratoire est réservé aux rôles autorisés; les caissiers ne voient pas les résultats. L’interface ne remplace pas les contrôles serveur et les permissions personnalisées ne sont pas encore prises en charge.</p></div>
  </section>;
}
