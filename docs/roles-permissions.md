# Matrice des rôles et permissions — NEXORA

**Version :** 2.0 · **Périmètre :** contrôles métier, rôles par magasin et console d’administration globale · **Rôle d’établissement spécial :** `owner`; les autres rôles sont persistés dans `organization_roles`.

## 1. Principes de sécurité

1. Une permission est évaluée sur le serveur à chaque appel tRPC, après authentification et vérification de l’appartenance à l’établissement demandé. Les identifiants d’un autre établissement ne donnent aucun accès.
2. Le refus est la règle par défaut : une action absente de la matrice, une procédure non classée ou une action d’un module métier non livré doit être refusée côté serveur. Masquer un bouton ou un onglet ne constitue jamais un contrôle d’accès.
3. Les permissions sont attachées à une définition de rôle propre à `organizationId`; `memberships.role` référence son `roleKey`. Il n’existe pas de permissions individuelles. L’admin global (`users.role = admin`) définit les rôles; l’owner du magasin les attribue à ses membres. Le rôle spécial `owner` n’est pas éditable ni attribuable par l’interface.
4. L’owner peut rattacher par adresse e-mail un compte NEXORA existant ou créer un compte local avec nom, adresse e-mail et mot de passe initial, en sélectionnant un rôle existant de son magasin. Il peut ensuite attribuer un autre rôle existant aux membres non-owner. La création locale reste désactivée tant que la table issue de la migration de sécurité n’est pas détectée; elle n’envoie pas d’e-mail et impose un changement du mot de passe à la première connexion. Aucun rôle propriétaire ne peut être attribué par ces flux.
5. Les changements de rôle de membre sont réservés à l’owner et limités aux rôles du même magasin; un membre owner reste protégé. La suppression d’un membre n’est pas livrée. L’admin global ne peut supprimer qu’une définition de rôle inutilisée; les ventes validées ne peuvent pas être effacées par l’API actuelle.
6. L’activité détermine les modules visibles, mais n’accorde aucun droit. Le profil Laboratoire garde son catalogue et ses flux isolés. Le Cabinet médical offre patients et rendez-vous à `owner`/`manager`/`cashier`, tandis que consultations, notes, ordonnances modifiables, demandes d’analyses au Cabinet et historique clinique sont réservés à `owner`/`manager`. Les analyses prescrites au Cabinet ne sont pas transmises automatiquement à un Laboratoire distinct.
7. Les protections de l’interface sont une aide d’usage. L’autorisation effective appartient aux procédures serveur. Les secrets d’application, paramètres de compte de plateforme et privilèges d’administration globale ne sont pas des droits d’établissement.

## 2. Légende

- **R** : lecture; **C** : création; **M** : modification; **D** : suppression.
- **R limité** : lecture limitée, sans les champs sensibles (coût/prix d’achat des produits).
- **—** : refus.
- Les opérations combinées restent distinctes dans la conception, même si l’API actuelle regroupe création/modification de fiche dans une mutation `save`.

## 3. Matrice fonctionnelle par défaut

Les colonnes ci-dessous décrivent les permissions initiales proposées à la création d’un magasin. L’admin global peut modifier le nom et les permissions de `manager`, `cashier` et `viewer` pour chaque magasin, créer d’autres rôles, ou supprimer une définition inutilisée; il n’existe donc pas de matrice universelle immuable. La permission `team:add` est réservée à l’owner et ne peut pas être accordée à un rôle personnalisé. Le rôle `owner` est un rôle spécial dont les permissions sont fixées côté serveur.

| Module / opération | `owner` | `manager` | `cashier` | `viewer` |
| --- | --- | --- | --- | --- |
| Vue d’ensemble financière (`dashboard`) | R | R | — | — |
| Clients : fiches et coordonnées | R/C/M | R/C/M | R/C | R |
| Historique des ventes rattaché à une fiche client | R | R | R | — |
| Produits : consulter le catalogue, prix de vente et stock | R | R | R limité | R limité |
| Produits : créer une fiche | C | C | — | — |
| Produits : modifier la fiche et ajuster le stock | M | M | — | — |
| Coût / prix d’achat des produits | R | R | — | — |
| Ventes : liste et tickets/factures | R | R | R | — |
| Ventes : enregistrer une vente | C | C | C | — |
| Ventes : modifier/supprimer une vente existante | — | — | — | — |
| Dépenses : consulter | R | R | — | — |
| Dépenses : créer | C | C | — | — |
| Dépenses : modifier/supprimer | — | — | — | — |
| Équipe : consulter les noms, e-mails et rôles | R | R | — | — |
| Équipe : rattacher un compte / attribuer un rôle existant | C/M | — | — | — |
| Invitation par e-mail et retrait d’un membre | — | — | — | — |
| Contexte et métadonnées de l’établissement retournés par `workspace.list` | R | R | R | R |
| Modifier les paramètres de l’établissement | M | M | — | — |
| Suppression de clients, produits ou dépenses | — | — | — | — |
| Laboratoire : patients, demandes, échantillons | R/C | R/C | R/C | — |
| Laboratoire : catalogue d’analyses | R/C | R/C | R | — |
| Laboratoire : résultats et validation | R/C/M avant validation | R/C/M avant validation | — | — |
| Laboratoire : paiements et reçus | R/C | R/C | R/C | — |
| Cabinet : patients et rendez-vous | R/C | R/C | R/C | — |
| Cabinet : consultations et notes cliniques | R/C | R/C | — | — |
| Cabinet : prescriptions, édition, impression et historique | R/C/M | R/C/M | — | — |
| Cabinet : dossiers de soins et demandes d’analyses | R/C | R/C | — | — |

### Justification des rôles

- **Propriétaire (`owner`)** : rôle spécial de magasin, administration des paramètres, rattachement/création de comptes et attribution aux membres d’un rôle déjà défini pour ce magasin. Il ne peut pas définir de rôles ou permissions, gérer les catégories ni attribuer le rôle owner.
- **Responsable (`manager`)** : opérations métier et paramètres, avec accès en lecture à la liste d’équipe; ne peut pas ajouter, retirer ou reclasser un membre.
- **Caissier·ère (`cashier`)** : accès nécessaire au point de vente — consulter clients et catalogue sans coût d’achat, enregistrer des ventes et consulter les tickets. Pas d’accès aux dépenses, aux agrégats financiers du tableau de bord, aux paramètres ou à la liste des membres.
- **Consultation (`viewer`)** : lecture des fiches clients et du catalogue sans coût d’achat; aucune écriture et pas d’accès aux ventes, dépenses, agrégats financiers ou informations d’équipe.

À la création, l’owner choisit un rôle déjà existant dans son magasin; les choix par défaut `manager`, `cashier` et `viewer` peuvent être renommés ou remplacés par l’admin global. Le rattachement d’un compte existant refuse les adresses inconnues, ambiguës ou déjà membre. La création locale refuse toute adresse déjà associée à un compte NEXORA, stocke uniquement un hash scrypt salé, limite les échecs et impose le changement du mot de passe initial. Les historiques de ventes rattachés à une fiche client suivent le niveau de lecture des ventes : réservés à `owner`, `manager` et `cashier`. La procédure `workspace.list` renvoie aussi les métadonnées nécessaires au choix de contexte; cela n’autorise pas leur modification.

## 4. Registre d’application : documenté vs réellement protégé

| Fonction | État constaté avant intégration | État appliqué après intégration |
| --- | --- | --- |
| Authentification et appartenance à l’établissement | Appliquées côté serveur | Conservées, vérifiées avant chaque permission |
| `workspace.update` | `owner`/`manager` seulement | `owner`/`manager` seulement |
| Membres (`workspace.members`) | Tout membre de l’établissement pouvait lister les noms/e-mails/rôles | Permission `team:read` configurée pour le rôle; membres visibles dans l’établissement uniquement |
| Ajout et changement de rôle membre | Aucun flux d’ajout | `owner` seulement; rattachement/création avec rôle existant non-owner, et réaffectation d’un membre non-owner à un rôle existant du même magasin |
| Tableau de bord | Tout membre pouvait lire les agrégats de ventes, dépenses et clients | `owner`/`manager` seulement |
| Clients | Toute appartenance suffisait | lecture tous rôles; création `owner`/`manager`/`cashier`; modification `owner`/`manager` |
| Produits | Toute appartenance suffisait; la lecture exposait `cost` | lecture tous rôles sans coût pour `cashier`/`viewer`; création/modification et champ `cost` `owner`/`manager` seulement |
| Ventes | Toute appartenance suffisait pour lire/créer | lecture/création `owner`/`manager`/`cashier`; refus `viewer` |
| Dépenses | Toute appartenance suffisait pour lire/créer | lecture/création `owner`/`manager` seulement |
| Invitation par e-mail, retrait de membre et suppressions de données métier | Non implémentés | Toujours non implémentés et refusés |

La matrice d’Équipe reflète les permissions actuellement stockées pour les rôles du magasin. La console de l’admin global définit ces droits; le propriétaire ne peut que les attribuer. Le rattachement n’envoie aucun message. Lorsqu’il crée un compte local, le propriétaire doit communiquer l’adresse e-mail et le mot de passe provisoire par un canal sûr; l’application oblige la personne à le remplacer lors de sa première connexion. Manus OAuth reste disponible comme méthode d’authentification distincte.

## 5. Correspondance aux procédures

| Procédure tRPC | Permission contrôlée |
| --- | --- |
| `dashboard` | `dashboard:read` |
| `customers.list` | `customers:read` |
| `customers.save` sans `id` / avec `id` | `customers:create` / `customers:update` |
| `products.list` | `products:read`; champ `cost` conditionné par `products:readCost` |
| `products.save` sans `id` / avec `id` | `products:create` / `products:update` |
| `sales.list`, `sales.items` | `sales:read` |
| `sales.create` | `sales:create` |
| `expenses.list` / `expenses.create` | `expenses:read` / `expenses:create` |
| `workspace.members` | `team:read` |
| `workspace.addMember`, `workspace.createLocalMember`, `workspace.updateMemberRole` | `team:add` / contrôle explicite owner; rôle de destination existant dans le même magasin |
| `auth.localAvailability` | détecte la présence du schéma local et masque l’authentification locale tant qu’il n’est pas prêt |
| `auth.localLogin` | vérification locale scrypt, verrouillage des échecs et émission d’un cookie de session court; refus si le schéma local est absent |
| `auth.changeInitialPassword` | session authentifiée avec changement initial obligatoire |
| `lab.workspace` | `lab:access`; les valeurs de résultats sont omises pour `cashier` |
| `lab.createPatient`, `lab.createRequest`, `lab.updateSample` | `lab:access`; activité Laboratoire exigée |
| `lab.createTest` | `lab:catalog:manage`; activité Laboratoire exigée |
| `lab.saveResult`, `lab.validateResult` | `lab:results:manage`; activité Laboratoire exigée |
| `lab.recordPayment` | `lab:payments:create`; activité Laboratoire exigée |
| `clinic.workspace`, `clinic.createPatient`, `clinic.createAppointment`, `clinic.updateAppointment` | `clinic:access`; activité Cabinet exigée; patients/rendez-vous isolés par établissement |
| `clinic.createConsultation` | `clinic:consultations:manage`; activité Cabinet exigée; patient et rendez-vous vérifiés dans le même établissement |
| `clinic.clinicalRecords` | `clinic:history:read`; Cabinet exigé; `owner`/`manager` uniquement |
| `clinic.createPrescription`, `clinic.updatePrescription` | `clinic:prescriptions:manage`; patient/ordonnance du même établissement; les éditions conservent un snapshot précédent |
| `clinic.createLabRequests` | `clinic:prescriptions:manage`; vérifie le patient du même établissement; aucune transmission inter-établissement |
| `workspace.roles` | `team:read`; rôles de ce magasin uniquement |
| `products.categories` | `products:read`, `products:create` ou `products:update`; catégories du magasin uniquement |
| `platform.organizations`, `platform.roles.*`, `platform.categories.*` | `users.role = admin` uniquement; aucun accès implicite aux données métier |
| `workspace.update` | `settings:update` |
| `workspace.list` | lecture des rattachements et métadonnées des établissements du compte connecté |
| `workspace.create` | tout utilisateur authentifié peut créer son propre établissement; le créateur devient propriétaire |

Le module Laboratoire conserve patients, analyses, demandes, échantillons, résultats et paiements dans des tables distinctes du Commerce; les contrôles vérifient l’établissement sur chaque chemin de lecture/écriture. La validation fige le résultat dans les mutations ordinaires; les montants de reçu gardent le solde restant. Les reçus financiers et comptes rendus de résultats ont des rendus imprimables distincts. Le Cabinet stocke séparément patients, rendez-vous, consultations, prescriptions et demandes d’analyses. Les modifications d’ordonnance conservent le snapshot de l’ancienne version; l’impression est disponible, et l’historique patient rassemble consultations, prescriptions et analyses demandées par date. Le catalogue 2025 reste un référentiel documentaire sans posologie automatique. Les demandes saisies au Cabinet ne sont pas transmises automatiquement à un Laboratoire distinct. Aucun statut de conformité réglementaire n’est revendiqué.

Aucune `organizationId` seule ne prouve un droit. Le flux d’ajout vérifie le rôle propriétaire et l’accès à l’établissement côté serveur. Il n’expose pas de répertoire de comptes et ne crée pas de privilège `owner` pour la nouvelle adhésion.

## 6. Stockage, audit et évolution

Les migrations `drizzle/0003_laboratory_workflows.sql`, `drizzle/0004_clinic_workflows.sql` et `drizzle/0005_minor_karma.sql`/`0006_wealthy_black_cat.sql` sont additives. Ces deux dernières ajoutent les ordonnances, lignes médicament, demandes d’analyses, audit de versions et métadonnées de modification sans insérer de dossiers métier. Les tests RBAC utilisent des fonctions simulées et ne créent aucun dossier de patient.

Le rôle spécial reste identifié dans `memberships.role`; les autres valeurs référencent une définition de `organization_roles` propre au magasin. La migration `0008_organization_rbac_categories.sql` crée les catalogues, initialise les rôles de base et importe les catégories distinctes de `products.category` sans modifier les produits. Une migration additive crée aussi `local_credentials`, indexe l’adresse normalisée et conserve le hash, l’état de changement initial et le verrouillage des tentatives. Les comptes locaux partagent `users.openId` et le format de session actuel; les cookies locaux sont HTTP-only, `Secure`, `SameSite=None` pour le Preview intégré et limités à 12 heures. Les mutations tRPC utilisent une protection CSRF double-submit. La migration 0008 a été inspectée puis appliquée au schéma partagé; ses deux tables sont présentes, les trois rôles initiaux du magasin existant ont été créés, toutes les adhésions non-owner correspondent à un rôle, et les catégories préexistantes ont été importées (aucune catégorie produit n’était présente au moment de la migration). Les tests fonctionnels n’insèrent aucun dossier métier. Aucun parcours de récupération/réinitialisation des mots de passe locaux n’est encore fourni; aucun courriel de réinitialisation n’est prétendu. Les créations de ventes/dépenses et ajustements de stock conservent leurs auteurs. Il n’y a pas de journal d’audit général des lectures ou changements de rôles; les dates d’adhésion ne sont pas un audit d’activité.

Toute évolution vers les invitations par e-mail, le retrait d’un membre ou des droits personnalisés devra définir le cycle de vie, les protections contre l’élévation de privilèges, l’envoi/révocation et, si nécessaire, les migrations avant d’être livrée.


## 7. Administration globale par magasin

`users.role = admin` désigne l’administrateur global de NEXORA; `memberships.role = owner` désigne uniquement le propriétaire d’un établissement. Les procédures `platform.*` vérifient le premier rôle directement côté serveur et ne confèrent pas d’accès implicite aux ventes, clients, patients, dossiers cliniques ou finances. La console ne récupère que les informations minimales du magasin (identifiant, nom, activité) et ses catalogues de rôles/catégories.

Les rôles sont séparés par `organizationId`. Les magasins existants reçoivent les définitions initiales `manager`, `cashier` et `viewer` avec les permissions par défaut documentées ci-dessus; les nouveaux magasins les insèrent à leur création. `owner` reste spécial, non éditable et non attribuable. `team:add` est réservée au propriétaire et refusée lors de la création ou modification d’un rôle personnalisé. Un rôle en cours d’utilisation ne peut pas être supprimé. L’owner peut rattacher/créer un membre et lui attribuer un rôle de son magasin; l’API vérifie aussi le magasin du membre cible, et protège les adhésions owner.

Les catégories de produits sont également propres au magasin. L’admin global seul peut créer, renommer ou supprimer; le renommage met à jour les produits du magasin et la suppression est refusée lorsqu’une catégorie est utilisée. Les utilisateurs munis d’un droit produit approprié consultent les catégories et choisissent un élément existant; le serveur vérifie que la valeur appartient à ce magasin.
