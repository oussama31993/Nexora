# Plan produit et design — NEXORA

## Objectif et périmètre
Faire évoluer le MVP web NEXORA vers une plateforme multi-activités extensible, adaptée aux métiers exercés en Algérie. L’interface sélectionne un profil d’activité, ajuste les modules, leurs onglets et les filtres contextuels, tout en réutilisant le socle authentifié par établissement. Les profils de référence couvrent le commerce de détail et de gros, la pharmacie, les cabinets médicaux/dentaires et centres de soins, les laboratoires médicaux, la restauration, l’hébergement touristique, les garages, le BTP et la maintenance, les services professionnels, l’éducation et la formation, l’agriculture et l’élevage, la fabrication, le transport et la logistique, l’immobilier et la location. Ce catalogue est extensible et ne prétend pas couvrir exhaustivement toutes les activités locales.

Le MVP Commerce déjà livré demeure opérationnel pour les profils où ventes, clients commerciaux, catalogue et stocks sont utiles. Les profils cabinet/centre de soins et laboratoire utilisent des termes et des espaces distincts : patients, dossiers, rendez-vous, consultations, prescriptions, demandes d’analyses, échantillons et résultats. Ils ne chargent pas et n’affichent pas les modules Ventes, Clients commerciaux, Produits et Stock. Les onglets spécifiques aux autres métiers sont des espaces de préparation clairement identifiés comme non livrés tant que leurs workflows et leur persistance ne sont pas développés. Aucun dossier médical, prescription ou résultat ne sera simulé.

## Architecture et décisions d’implémentation
Le starter React + TypeScript + Vite, Express, tRPC et Drizzle/MySQL reste inchangé. Le profil est enregistré dans le champ existant `organizations.activity` sous forme d’identifiant stable; aucune migration n’est requise. Un catalogue frontend central décrit les profils, leurs onglets et leurs facettes de filtre. Les anciennes valeurs d’activité sont normalisées pour préserver les établissements existants. Les activités inconnues retombent sur un profil neutre sans modules Commerce activés par défaut; une variante explicite « autre activité · Commerce activé » permet de l’activer pour une activité personnalisée qui en a besoin. Des filtres réels sont ajoutés aux listes Commerce qui disposent déjà de données, notamment l’état de stock, le statut et le mode de paiement; les filtres spécialisés sont définis par module mais ne sont pas présentés comme opérationnels avant livraison de leurs données.

L’isolation des données par `organizationId`, les procédures tRPC authentifiées et les rôles existants sont conservés. Les requêtes Commerce côté client sont désactivées pour les profils non commerciaux. Cette livraison est une évolution de navigation et de présentation, pas un dossier médical réglementé. Les prescriptions, dossiers, examens, résultats, intégrations de laboratoire, facturation réglementaire, taxes, tarifs et obligations algériennes restent à concevoir, implémenter et faire valider localement avant usage professionnel. Aucune conformité juridique n’est affirmée. Les paramètres fiscaux et métier devront rester configurables.

Structure du projet : `client/src/lib/business-profiles.ts` porte le catalogue déclaratif des profils, modules et facettes; `client/src/pages/Home.tsx` compose la navigation, les vues commerciales livrées et les espaces spécialisés non livrés; `client/src/components` accueille les composants communs; `drizzle/schema.ts` et `drizzle/` conservent le modèle MVP existant; `server/db.ts` et `server/routers.ts` gardent les lectures/écritures authentifiées; `client/public/manus-routes.json` demeure le manifeste des routes. Les prochaines entités propres à un métier seront ajoutées dans des tables et procédures séparées par organisation, sans réutiliser les tables clients/produits pour patients ou données de soins.

## Direction visuelle
Trois pistes : Swiss editorial / console analytique (0,07), atelier brutaliste industriel (0,05), néo-banque néon (0,04). Choix : Swiss editorial / console analytique, pour sa lisibilité professionnelle et son identité sans surcharge.

- **Mouvement** : design éditorial suisse contemporain appliqué à un cockpit de gestion.
- **Principes** : hiérarchie typographique franche; densité d’information maîtrisée; navigation métier persistante; états et chiffres toujours explicites.
- **Couleurs** : fond ivoire très pâle, encre bleu nuit et accent teal profond; couleurs d’état sobres (vert, ambre, rouge) réservées aux signaux opérationnels.
- **Mise en page** : rail latéral compact, barre d’action supérieure, contenu principal asymétrique, surfaces à bordures fines plutôt qu’une grille uniforme.
- **Signatures** : monogramme N découpé en ruban; bandeau de contexte d’établissement; repères d’état opérationnel.
- **Interactions** : accès rapide aux tâches réellement disponibles, formulaires courts, feedback clair; les espaces non livrés sont explicitement distingués des outils opérationnels.
- **Animations** : transitions discrètes de 150–220 ms, respect de `prefers-reduced-motion`; aucune animation décorative continue.
- **Typographie** : system sans-serif nette pour interface, chiffres tabulaires pour montants/indicateurs; titres en graisse 600 et libellés compacts.
- **Essence de marque** : « Le poste de pilotage qui s’adapte à votre métier. » Personnalité : clair, fiable, modulaire.
- **Voix** : titres directs et microcopies concrètes. Exemples : « Votre activité, en un coup d’œil »; « Ouvrir les dossiers patients ».
- **Logotype** : symbole N géométrique formé de deux chevrons connectés, accompagné du mot-symbole NEXORA.
- **Couleur signature** : teal profond `#087E78`.

## Limites et évolution
Les profils métier déterminent l’interface, pas encore toutes les capacités métier de l’ERP. Le MVP ne livre pas les workflows médicaux réglementés, la prescription électronique, la gestion d’analyses, les dossiers patients, les intégrations tierces, les permissions granulaires, les notifications métier ou les obligations fiscales/juridiques. L’authentification réelle et le cloisonnement existants restent requis. Les migrations futures seront additives; aucune donnée ne sera supprimée ou réinitialisée. Le produit reste non publié publiquement sans demande explicite.
