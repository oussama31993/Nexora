# Matrice des rôles et permissions — NEXORA

**Version de conception :** 1.0 · **Périmètre :** procédures métier et interface actuellement livrées · **Rôles persistés :** `owner`, `manager`, `cashier`, `viewer`.

## 1. Principes de sécurité

1. Une permission est évaluée sur le serveur à chaque appel tRPC, après authentification et vérification de l’appartenance à l’établissement demandé. Les identifiants d’un autre établissement ne donnent aucun accès.
2. Le refus est la règle par défaut : une action absente de la matrice, une procédure non classée ou une action d’un module métier non livré doit être refusée côté serveur. Masquer un bouton ou un onglet ne constitue jamais un contrôle d’accès.
3. Les permissions sont attachées au rôle du membre dans `memberships.role`. Il n’existe pas de permissions personnalisées par utilisateur ni d’écran permettant d’inviter des membres ou de changer leurs rôles.
4. Aucun endpoint de suppression métier n’est livré. Par conséquent, la suppression est refusée à tous les rôles; les ventes validées ne peuvent pas être effacées par l’API actuelle.
5. L’activité de l’établissement détermine les modules visibles, mais n’accorde aucun droit. Les modules spécialisés (pharmacie, cabinet médical, laboratoire, etc.) restent en préparation : aucune permission ne rend disponibles des dossiers, patients, ordonnances, analyses ou résultats qui ne sont pas implémentés.
6. Les protections de l’interface sont une aide d’usage. L’autorisation effective appartient aux procédures serveur. Les secrets d’application, paramètres de compte de plateforme et privilèges d’administration globale ne sont pas des droits d’établissement.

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
| Inviter/retirer un membre ou changer son rôle | — | — | — | — |
| Contexte et métadonnées de l’établissement retournés par `workspace.list` | R | R | R | R |
| Modifier les paramètres de l’établissement | M | M | — | — |
| Suppression de clients, produits ou dépenses | — | — | — | — |
| Modules métiers en préparation et données futures | — | — | — | — |

### Justification des rôles

- **Propriétaire (`owner`)** : administration des paramètres et accès complet aux opérations actuellement livrées; aucun pouvoir d’administration des membres n’est annoncé tant qu’aucune procédure correspondante n’existe.
- **Responsable (`manager`)** : opérations métier et paramètres, avec les mêmes limites d’API que le propriétaire pour la liste d’équipe; pas d’invitation, de changement de rôle ni de suppression.
- **Caissier·ère (`cashier`)** : accès nécessaire au point de vente — consulter clients et catalogue sans coût d’achat, enregistrer des ventes et consulter les tickets. Pas d’accès aux dépenses, aux agrégats financiers du tableau de bord, aux paramètres ou à la liste des membres.
- **Consultation (`viewer`)** : lecture des fiches clients et du catalogue sans coût d’achat; aucune écriture et pas d’accès aux ventes, dépenses, agrégats financiers ou informations d’équipe.

Les historiques de ventes rattachés à une fiche client suivent le niveau de lecture des ventes : réservés à `owner`, `manager` et `cashier`. La procédure existante `workspace.list` renvoie aussi aux membres les métadonnées nécessaires à la sélection du contexte (nom, activité, téléphone, adresse, langue, couleur et seuil de stock); l’accès en lecture à ces métadonnées ne signifie pas qu’ils peuvent les modifier. Les coordonnées personnelles de clients restent des données métier confidentielles, accessibles uniquement aux membres de l’établissement autorisés par les droits ci-dessus.

## 4. Registre d’application : documenté vs réellement protégé

| Fonction | État constaté avant intégration | État appliqué après intégration de cette matrice |
| --- | --- | --- |
| Authentification et appartenance à l’établissement | Appliquées côté serveur | Conservées, vérifiées avant chaque permission |
| `workspace.update` | `owner`/`manager` seulement | `owner`/`manager` seulement |
| Membres (`workspace.members`) | Tout membre de l’établissement pouvait lister les noms/e-mails/rôles | `owner`/`manager` seulement |
| Tableau de bord | Tout membre pouvait lire les agrégats de ventes, dépenses et clients | `owner`/`manager` seulement |
| Clients (lecture/écriture) | Toute appartenance suffisait | lecture `owner`/`manager`/`cashier`/`viewer`; création `owner`/`manager`/`cashier`; modification `owner`/`manager` |
| Produits (lecture/écriture) | Toute appartenance suffisait; la lecture exposait `cost` | lecture tous rôles sans coût pour `cashier`/`viewer`; création/modification et champ `cost` `owner`/`manager` seulement |
| Ventes et lignes de facture | Toute appartenance suffisait pour lire/créer | lecture/création `owner`/`manager`/`cashier`; refus `viewer` |
| Dépenses | Toute appartenance suffisait pour lire/créer | lecture/création `owner`/`manager` seulement |
| Interface | Navigation et mutations ne distinguaient pas la plupart des rôles | éléments d’action adaptés au rôle; le serveur reste l’autorité |
| Invitations, attribution des rôles, suppressions | Non implémentées | Toujours non implémentées et refusées |

**Lecture honnête de l’interface :** la matrice est une politique affichée et un résumé des permissions effectives codées. Elle n’est pas un éditeur de droits ni une preuve d’audit externe. La liste d’équipe est visible uniquement aux rôles autorisés; aucun changement de rôle n’est possible depuis NEXORA.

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
| `expenses.list` | `expenses:read` |
| `expenses.create` | `expenses:create` |
| `workspace.members` | `team:read` |
| `workspace.update` | `settings:update` |
| `workspace.list` | chaque utilisateur authentifié lit ses propres rattachements et métadonnées des établissements auxquels il appartient; les rôles retournés ne sont pas modifiables par cette API |
| `workspace.create` | tout utilisateur authentifié peut créer son propre établissement; la création lui attribue le rôle propriétaire |

Les contrôles métier ne doivent jamais accepter une `organizationId` seule comme preuve d’autorisation. Toute nouvelle procédure doit déclarer une permission et un test de refus avant d’être livrée.

## 6. Stockage, audit et évolution

Le rôle reste stocké dans l’enum existant `memberships.role`; aucune migration ni permission personnalisée n’est nécessaire pour cette matrice fixe. La création de ventes/dépenses et les ajustements de stock gardent leurs auteurs selon le schéma existant. Les coûts de produits sont renvoyés comme `null` pour `cashier` et `viewer`; aucune donnée n’est écrite ou altérée pour appliquer cette restriction. Il n’y a pas encore de journal d’audit général des lectures, changements de rôles ou paramètres; ne pas présenter les dates d’adhésion comme un audit d’activité.

Toute évolution future vers des droits personnalisés devra d’abord définir le modèle de persistance, l’interface d’administration, la protection contre l’élévation de privilèges et les migrations; elle ne doit pas être simulée par une préférence frontend. Toute nouvelle table métier devra également être cloisonnée par établissement et recevoir sa propre matrice avant exposition.
