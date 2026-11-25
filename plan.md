# Plan produit et design — NEXORA

## Objectif et périmètre
Créer un MVP web utilisable de NEXORA, plateforme ERP multi-activités. La première livraison couvre un tableau de bord et des espaces Commerce pour clients, produits/stock, ventes, dépenses, gestion des membres et paramètres d’établissement, en français avec préparatifs multilingues et RTL. Les données seront persistantes dans MySQL géré et séparées par établissement à travers des procédures serveur authentifiées. Le MVP ne prétend pas livrer le Desktop Electron, un serveur LAN, le mode hors ligne/synchronisation, les modules médicaux réglementés, la conformité juridique, ni les intégrations d’imprimantes/paiements.

## Conception et décisions techniques
Le starter existant React + TypeScript + Vite, Express, tRPC et Drizzle/MySQL est conservé. Les entités seront ajoutées par migration additive. Les procédures tRPC authentifiées devront vérifier l’appartenance et le rôle à chaque lecture/écriture; aucune donnée métier ne sera retournée sans établissement autorisé. La couche UI appellera ces procédures avec l’identité de l’utilisateur existante; pas de connexion fictive ni de données de démonstration présentées comme réelles. Les erreurs de contexte d’établissement conduisent à un écran de configuration initiale.

Structure : `client/src/pages` contient l’application et les vues par module; `client/src/components` garde les composants communs; `client/src/lib` les clients tRPC et utilitaires; `drizzle/schema.ts` et `drizzle/` décrivent le modèle et migrations; `server/db.ts` porte les opérations SQL paramétrées; `server/routers.ts` expose les procédures; `public/manus-routes.json` déclare les routes de page.

## Direction visuelle
Trois pistes : Swiss editorial / console analytique (0,07), atelier brutaliste industriel (0,05), néo-banque néon (0,04). Choix : Swiss editorial / console analytique, pour sa lisibilité professionnelle et son identité sans surcharge.

- **Mouvement** : design éditorial suisse contemporain appliqué à un cockpit de gestion.
- **Principes** : hiérarchie typographique franche; densité d’information maîtrisée; navigation métier persistante; états et chiffres toujours explicites.
- **Couleurs** : fond ivoire très pâle, encre bleu nuit et accent teal profond; couleurs d’état sobres (vert, ambre, rouge) réservées aux signaux opérationnels.
- **Mise en page** : rail latéral compact, barre d’action supérieure, contenu principal asymétrique, surfaces à bordures fines plutôt qu’une grille de cartes uniforme.
- **Signatures** : monogramme N découpé en ruban; bandeau de contexte d’établissement; petits repères de synchronisation/état.
- **Interactions** : accès rapide aux actions de création, formulaires courts, feedback clair et confirmation explicite pour opérations qui affectent stock ou ventes.
- **Animations** : transitions discrètes de 150–220 ms, apparition légère des panneaux, respect de `prefers-reduced-motion`; aucune animation décorative continue.
- **Typographie** : system sans-serif nette pour interface, chiffres tabulaires pour montants/indicateurs; titres en graisse 600 et libellés compacts.
- **Essence de marque** : « Le poste de pilotage qui s’adapte à votre métier. » Personnalité : clair, fiable, modulaire.
- **Voix** : titres directs et microcopies concrètes. Exemples : « Votre activité, en un coup d’œil »; « Créer une vente ».
- **Logotype** : symbole N géométrique formé de deux chevrons connectés, accompagné du mot-symbole NEXORA.
- **Couleur signature** : teal profond `#087E78`.

## Limites et évolution
Le moteur vise un seul module Commerce exploitable avant d’ouvrir les modules médicaux et de laboratoire. Les opérations financières ne doivent pas écraser les pièces historiques; l’audit, les permissions granulaires et les règles fiscales nécessitent des versions ultérieures avant commercialisation. La gestion d’utilisateurs se limite au rattachement/affichage des membres authentifiés et rôles réellement supportés; aucune invitation ou délégation non implémentée ne sera simulée. Développement et production partagent la base gérée : toute évolution de schéma reste additive et aucune donnée utilisateur ne doit être supprimée ou réinitialisée.
