# Matrice des rôles et permissions — NEXORA

**Version de conception :** 1.6 · **Périmètre :** procédures métier et interface actuellement livrées · **Rôles persistés :** `owner`, `manager`, `cashier`, `viewer`.

## 1. Principes de sécurité

1. Une permission est évaluée sur le serveur à chaque appel tRPC, après authentification et vérification de l’appartenance à l’établissement demandé. Les identifiants d’un autre établissement ne donnent aucun accès.
2. Le refus est la règle par défaut : une action absente de la matrice, une procédure non classée ou une action d’un module métier non livré doit être refusée côté serveur. Masquer un bouton ou un onglet ne constitue jamais un contrôle d’accès.
3. Les permissions sont attachées au rôle du membre dans `memberships.role`. Il n’existe pas de permissions personnalisées par utilisateur ni d’écran permettant de changer le rôle d’un membre.
4. Le propriétaire peut rattacher par adresse e-mail un compte NEXORA existant, ou créer un compte local avec nom, adresse e-mail et mot de passe initial. La création locale reste désactivée tant que la table issue de la migration additive n’est pas détectée. Elle n’envoie pas d’e-mail; le nouveau compte doit changer son mot de passe à la première connexion. Aucun rôle propriétaire ne peut être attribué par le flux.
5. Aucun endpoint de suppression ou de changement de rôle métier n’est livré. Par conséquent, la suppression et la modification d’un rôle sont refusées à tous les rôles; les ventes validées ne peuvent pas être effacées par l’API actuelle.
6. L’activité détermine les modules visibles, mais n’accorde aucun droit. Le profil Laboratoire garde son catalogue et ses flux isolés. Le Cabinet médical offre patients et rendez-vous à `owner`/`manager`/`cashier`, tandis que consultations, notes, ordonnances modifiables, demandes d’analyses au Cabinet et historique clinique sont réservés à `owner`/`manager`. Les analyses prescrites au Cabinet ne sont pas transmises automatiquement à un Laboratoire distinct.
7. Les protections de l’interface sont une aide d’usage. L’autorisation effective appartient aux procédures serveur. Les secrets d’application, paramètres de compte de plateforme et privilèges d’administration globale ne sont pas des droits d’établissement.

## 2. Légende

- **R** : lecture; **C** : création; **M** : modification; **D** : suppression.
- **R limité** : lecture limitée, sans les champs sensibles (coût/prix d’achat des produits).
- **—** : refus.
- Les opérations combinées restent distinctes dans la conception, même si l’API actuelle regroupe création/modification de fiche dans une mutation `save`.

## 3. Matrice fonctionnelle cible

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
| Équipe : ajouter un membre (compte existant ou compte local) | C | — | — | — |
| Invitation par e-mail, retrait et changement de rôle | — | — | — | — |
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

- **Propriétaire (`owner`)** : administration des paramètres, rattachement de comptes NEXORA existants et création de comptes locaux avec rôle non propriétaire; accès complet aux opérations actuellement livrées. Aucun e-mail d’invitation, attribution de rôle propriétaire ni suppression n’est exposé.
- **Responsable (`manager`)** : opérations métier et paramètres, avec accès en lecture à la liste d’équipe; ne peut pas ajouter, retirer ou reclasser un membre.
- **Caissier·ère (`cashier`)** : accès nécessaire au point de vente — consulter clients et catalogue sans coût d’achat, enregistrer des ventes et consulter les tickets. Pas d’accès aux dépenses, aux agrégats financiers du tableau de bord, aux paramètres ou à la liste des membres.
- **Consultation (`viewer`)** : lecture des fiches clients et du catalogue sans coût d’achat; aucune écriture et pas d’accès aux ventes, dépenses, agrégats financiers ou informations d’équipe.

Pour tout ajout, seul le rôle `manager`, `cashier` ou `viewer` est sélectionnable. Le rattachement d’un compte existant refuse les adresses inconnues, ambiguës ou déjà membre. La création locale refuse toute adresse déjà associée à un compte NEXORA, stocke uniquement un hash scrypt salé, limite les échecs et impose le changement du mot de passe initial. Les historiques de ventes rattachés à une fiche client suivent le niveau de lecture des ventes : réservés à `owner`, `manager` et `cashier`. La procédure `workspace.list` renvoie aussi les métadonnées nécessaires au choix de contexte; cela n’autorise pas leur modification.

## 4. Registre d’application : documenté vs réellement protégé

| Fonction | État constaté avant intégration | État appliqué après intégration |
| --- | --- | --- |
| Authentification et appartenance à l’établissement | Appliquées côté serveur | Conservées, vérifiées avant chaque permission |
| `workspace.update` | `owner`/`manager` seulement | `owner`/`manager` seulement |
| Membres (`workspace.members`) | Tout membre de l’établissement pouvait lister les noms/e-mails/rôles | `owner`/`manager` seulement |
| Ajout d’un membre | Aucun flux d’ajout | `owner` seulement; rattachement d’un compte inscrit; création locale atomique avec rôle non propriétaire, masquée et refusée tant que la migration locale n’est pas détectée |
| Tableau de bord | Tout membre pouvait lire les agrégats de ventes, dépenses et clients | `owner`/`manager` seulement |
| Clients | Toute appartenance suffisait | lecture tous rôles; création `owner`/`manager`/`cashier`; modification `owner`/`manager` |
| Produits | Toute appartenance suffisait; la lecture exposait `cost` | lecture tous rôles sans coût pour `cashier`/`viewer`; création/modification et champ `cost` `owner`/`manager` seulement |
| Ventes | Toute appartenance suffisait pour lire/créer | lecture/création `owner`/`manager`/`cashier`; refus `viewer` |
| Dépenses | Toute appartenance suffisait pour lire/créer | lecture/création `owner`/`manager` seulement |
| Invitation par e-mail, retrait, changement de rôle, suppressions | Non implémentés | Toujours non implémentés et refusés |

La matrice est une politique appliquée, pas un éditeur de droits. Le rattachement n’envoie aucun message. Lorsqu’il crée un compte local, le propriétaire doit communiquer l’adresse e-mail et le mot de passe provisoire par un canal sûr; l’application oblige la personne à le remplacer lors de sa première connexion. Manus OAuth reste disponible comme méthode d’authentification distincte.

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
| `workspace.addMember`, `workspace.createLocalMember` | `team:add`; propriétaire seulement |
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
| `workspace.update` | `settings:update` |
| `workspace.list` | lecture des rattachements et métadonnées des établissements du compte connecté |
| `workspace.create` | tout utilisateur authentifié peut créer son propre établissement; le créateur devient propriétaire |

Le module Laboratoire conserve patients, analyses, demandes, échantillons, résultats et paiements dans des tables distinctes du Commerce; les contrôles vérifient l’établissement sur chaque chemin de lecture/écriture. La validation fige le résultat dans les mutations ordinaires; les montants de reçu gardent le solde restant. Les reçus financiers et comptes rendus de résultats ont des rendus imprimables distincts. Le Cabinet stocke séparément patients, rendez-vous, consultations, prescriptions et demandes d’analyses. Les modifications d’ordonnance conservent le snapshot de l’ancienne version; l’impression est disponible, et l’historique patient rassemble consultations, prescriptions et analyses demandées par date. Le catalogue 2025 reste un référentiel documentaire sans posologie automatique. Les demandes saisies au Cabinet ne sont pas transmises automatiquement à un Laboratoire distinct. Aucun statut de conformité réglementaire n’est revendiqué.

Aucune `organizationId` seule ne prouve un droit. Le flux d’ajout vérifie le rôle propriétaire et l’accès à l’établissement côté serveur. Il n’expose pas de répertoire de comptes et ne crée pas de privilège `owner` pour la nouvelle adhésion.

## 6. Stockage, audit et évolution

Les migrations `drizzle/0003_laboratory_workflows.sql`, `drizzle/0004_clinic_workflows.sql` et `drizzle/0005_minor_karma.sql`/`0006_wealthy_black_cat.sql` sont additives. Ces deux dernières ajoutent les ordonnances, lignes médicament, demandes d’analyses, audit de versions et métadonnées de modification sans insérer de dossiers métier. Les tests RBAC utilisent des fonctions simulées et ne créent aucun dossier de patient.

Le rôle reste stocké dans `memberships.role`. Une migration additive crée `local_credentials`, indexe l’adresse normalisée et conserve le hash, l’état de changement initial et le verrouillage des tentatives. Les comptes locaux partagent `users.openId` et le format de session actuel; les cookies locaux sont HTTP-only, `Secure`, `SameSite=None` pour le Preview intégré et limités à 12 heures. Les mutations tRPC utilisent une protection CSRF double-submit. La migration doit être appliquée avant activation en base; l’interface et les endpoints sont fermés par défaut tant que la table n’est pas détectée. Elle n’est pas exécutée pendant les tests contre la base partagée. Aucun parcours de récupération/réinitialisation des mots de passe locaux n’est encore fourni; aucun courriel de réinitialisation n’est prétendu. Les créations de ventes/dépenses et ajustements de stock conservent leurs auteurs. Il n’y a pas de journal d’audit général des lectures ou changements de rôles; les dates d’adhésion ne sont pas un audit d’activité.

Toute évolution vers les invitations par e-mail, le retrait d’un membre ou des droits personnalisés devra définir le cycle de vie, les protections contre l’élévation de privilèges, l’envoi/révocation et, si nécessaire, les migrations avant d’être livrée.
