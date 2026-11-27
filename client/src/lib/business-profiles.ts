export type ModuleDefinition = {
  id: string;
  label: string;
  icon: string;
  filters: string[];
  available: boolean;
  description: string;
};

export type BusinessProfile = {
  id: string;
  label: string;
  category: string;
  commerce: boolean;
  modules: ModuleDefinition[];
};

const common: ModuleDefinition[] = [
  { id: "dashboard", label: "Vue d’ensemble", icon: "LayoutDashboard", filters: ["Période"], available: true, description: "Indicateurs disponibles pour cet établissement." },
  { id: "expenses", label: "Dépenses", icon: "Wallet", filters: ["Période", "Catégorie", "Mode de paiement"], available: true, description: "Suivi des dépenses communes de l’établissement." },
  { id: "team", label: "Équipe", icon: "Users", filters: ["Rôle"], available: true, description: "Membres rattachés à cet établissement." },
  { id: "settings", label: "Paramètres", icon: "Settings", filters: ["Préférences"], available: true, description: "Identité et préférences de l’établissement." },
];

const commerceModules: ModuleDefinition[] = [
  { id: "sales", label: "Ventes", icon: "ShoppingCart", filters: ["Période", "Statut", "Mode de paiement"], available: true, description: "Ventes et factures enregistrées pour cette activité." },
  { id: "customers", label: "Clients", icon: "Users", filters: ["Recherche", "Date d’ajout"], available: true, description: "Fiches de clientèle commerciale." },
  { id: "products", label: "Produits & stock", icon: "Package", filters: ["Recherche", "Catégorie", "État du stock"], available: true, description: "Catalogue commercial et niveaux de stock." },
];

function modulePage(id: string, label: string, icon: string, description: string, filters: string[]) : ModuleDefinition {
  return { id: `module:${id}`, label, icon, description, filters, available: false };
}
function labModulePage(id: string, label: string, icon: string, description: string, filters: string[]) : ModuleDefinition {
  return { ...modulePage(id, label, icon, description, filters), available: true };
}

function profile(id: string, label: string, category: string, commerce: boolean, modules: ModuleDefinition[]): BusinessProfile {
  return { id, label, category, commerce, modules: [...common.slice(0, 1), ...modules, ...common.slice(1)] };
}

export const businessProfiles: BusinessProfile[] = [
  profile("retail", "Commerce de détail et de gros", "Commerce", true, commerceModules),
  profile("pharmacy", "Pharmacie", "Santé et bien-être", true, [
    ...commerceModules,
    modulePage("dispensing", "Délivrances", "ClipboardList", "Suivi spécialisé à concevoir pour la délivrance en pharmacie.", ["Date", "État", "Prescripteur"]),
    modulePage("suppliers", "Fournisseurs", "Truck", "Référentiel fournisseur et approvisionnements à développer.", ["Recherche", "Catégorie", "Échéance"]),
  ]),
  profile("health-clinic", "Cabinet médical, dentaire ou centre de soins", "Santé", false, [
    { ...modulePage("patients", "Patients", "HeartPulse", "Ajouter et rechercher les patients rattachés à ce cabinet.", ["Recherche patient", "Téléphone", "Date de naissance"]), available: true },
    { ...modulePage("appointments", "Rendez-vous", "CalendarDays", "Créer et suivre les rendez-vous des patients de ce cabinet.", ["Date", "Praticien", "Statut", "Type de soin"]), available: true },
    { ...modulePage("consultations", "Consultations", "Stethoscope", "Enregistrer les consultations; les notes sont réservées au propriétaire et au responsable.", ["Date", "Praticien", "Type de consultation"]), available: true },
    { ...modulePage("prescriptions", "Ordonnances", "FileText", "Créer, modifier, imprimer et retrouver les prescriptions du patient; chaque modification conserve une version antérieure.", ["Date", "Patient", "Prescripteur"]), available: true },
    { ...modulePage("care-records", "Dossiers de soins", "ClipboardList", "Historique chronologique par patient des consultations, ordonnances et analyses demandées.", ["Patient", "Type de soin", "Date"]), available: true },
  ]),
  profile("medical-lab", "Laboratoire médical", "Santé", false, [
    labModulePage("lab-requests", "Demandes d’analyse", "FilePlus2", "Créer une demande patient, choisir les analyses et suivre le tarif.", ["Date", "Prescripteur", "Statut", "Analyse"]),
    labModulePage("samples", "Échantillons", "TestTube2", "Identifier les prélèvements par type et suivre leur progression.", ["Date de prélèvement", "Type", "État"]),
    labModulePage("results", "Résultats", "FlaskConical", "Saisir les résultats et les faire valider par un responsable.", ["Analyse", "Patient", "Date", "Validation"]),
    labModulePage("lab-reports", "Comptes rendus", "FileText", "Imprimer un compte rendu provisoire ou validé et les reçus de paiement.", ["Date", "Prescripteur", "Statut"]),
  ]),
  profile("restaurant", "Restaurant, café ou traiteur", "Restauration", true, [
    ...commerceModules,
    modulePage("orders", "Commandes", "ClipboardList", "Cycle de commande et service à construire.", ["Période", "Canal", "Statut", "Table"]),
    modulePage("reservations", "Réservations", "CalendarDays", "Planning des réservations à développer.", ["Date", "Couverts", "Statut"]),
    modulePage("menu", "Carte et menus", "BookOpen", "Gestion de carte et menus à développer.", ["Catégorie", "Disponible", "Service"]),
  ]),
  profile("hospitality", "Hébergement touristique", "Tourisme et hébergement", false, [
    modulePage("bookings", "Réservations", "CalendarDays", "Gestion des séjours et réservations à développer.", ["Dates", "État", "Canal", "Type d’hébergement"]),
    modulePage("rooms", "Chambres et unités", "BedDouble", "Inventaire et disponibilité des unités à développer.", ["Type", "Disponibilité", "Capacité"]),
    modulePage("guests", "Voyageurs", "ContactRound", "Fiches voyageurs à développer, distinctes des clients commerciaux.", ["Recherche", "Pays", "Séjour"]),
    modulePage("housekeeping", "Entretien", "ClipboardCheck", "Planification de l’entretien à développer.", ["Unité", "Équipe", "État"]),
  ]),
  profile("garage", "Garage et réparation automobile", "Automobile", false, [
    modulePage("vehicles", "Véhicules", "CarFront", "Fiches véhicules et historique atelier à développer.", ["Recherche", "Immatriculation", "Marque"]),
    modulePage("work-orders", "Ordres de réparation", "Wrench", "Suivi des interventions atelier à développer.", ["Date", "État", "Technicien", "Type d’intervention"]),
    modulePage("garage-appointments", "Rendez-vous atelier", "CalendarDays", "Planning atelier à développer.", ["Date", "Technicien", "État"]),
    modulePage("parts", "Pièces et fournitures", "Package", "Gestion des pièces et de leur stock à développer.", ["Recherche", "Catégorie", "Disponibilité"]),
  ]),
  profile("construction", "BTP, artisanat et maintenance", "Chantier et maintenance", false, [
    modulePage("projects", "Projets", "FolderKanban", "Suivi des projets et marchés à développer.", ["Période", "État", "Responsable"]),
    modulePage("sites", "Chantiers", "HardHat", "Suivi de chantier à développer.", ["Localité", "Chef de chantier", "État"]),
    modulePage("work-orders", "Interventions", "Wrench", "Planification des interventions à développer.", ["Date", "Technicien", "Urgence", "Statut"]),
    modulePage("materials", "Matériaux", "Boxes", "Suivi des matériaux par projet à développer.", ["Projet", "Catégorie", "Disponibilité"]),
  ]),
  profile("professional-services", "Services professionnels", "Services", false, [
    modulePage("clients-services", "Clients et dossiers", "ContactRound", "Dossiers de clientèle de service à développer; séparés des dossiers de soins.", ["Recherche", "Type de mission", "État"]),
    modulePage("engagements", "Missions", "BriefcaseBusiness", "Suivi des missions et livrables à développer.", ["Période", "Responsable", "État"]),
    modulePage("quotes", "Devis et facturation", "FileText", "Devis et facturation adaptés aux services à développer.", ["Période", "État", "Échéance"]),
    modulePage("deliverables", "Livrables", "FolderCheck", "Suivi des livrables à développer.", ["Mission", "Date limite", "État"]),
  ]),
  profile("education", "Éducation et formation", "Éducation", false, [
    modulePage("learners", "Apprenants", "GraduationCap", "Dossiers apprenants à développer.", ["Recherche", "Formation", "Statut"]),
    modulePage("cohorts", "Classes et groupes", "UsersRound", "Gestion des groupes et sessions à développer.", ["Formation", "Période", "Formateur"]),
    modulePage("sessions", "Cours et séances", "CalendarDays", "Planning pédagogique à développer.", ["Date", "Formateur", "Cours"]),
    modulePage("attendance", "Présences", "ClipboardCheck", "Suivi des présences à développer.", ["Séance", "Groupe", "Statut"]),
    modulePage("assessments", "Évaluations", "NotebookPen", "Évaluations et résultats pédagogiques à développer.", ["Formation", "Période", "Type"]),
  ]),
  profile("agriculture", "Agriculture et élevage", "Agriculture", false, [
    modulePage("plots", "Parcelles et exploitations", "Map", "Registre des parcelles à développer.", ["Localité", "Culture", "Surface"]),
    modulePage("crops", "Cultures et campagnes", "Wheat", "Suivi des campagnes agricoles à développer.", ["Saison", "Culture", "Parcelle", "État"]),
    modulePage("farm-tasks", "Travaux et interventions", "Tractor", "Planification des travaux à développer.", ["Date", "Parcelle", "Équipe", "État"]),
    modulePage("livestock", "Élevage", "Beef", "Registre d’élevage à développer.", ["Espèce", "Lot", "État"]),
  ]),
  profile("manufacturing", "Fabrication et production", "Industrie", false, [
    modulePage("production-orders", "Ordres de fabrication", "Factory", "Planification de la production à développer.", ["Période", "Produit fini", "État", "Ligne"]),
    modulePage("raw-materials", "Matières premières", "Boxes", "Suivi des matières premières à développer.", ["Catégorie", "Fournisseur", "Disponibilité"]),
    modulePage("quality", "Qualité", "BadgeCheck", "Contrôle qualité et traçabilité à développer.", ["Lot", "Contrôle", "Résultat"]),
    modulePage("equipment", "Équipements", "Cog", "Suivi des équipements et maintenance à développer.", ["Atelier", "État", "Prochaine maintenance"]),
  ]),
  profile("transport", "Transport et logistique", "Transport", false, [
    modulePage("missions", "Missions et livraisons", "Route", "Planification des missions et livraisons à développer.", ["Date", "Trajet", "Conducteur", "État"]),
    modulePage("fleet", "Flotte", "Truck", "Gestion de flotte à développer.", ["Véhicule", "Disponibilité", "Échéance d’entretien"]),
    modulePage("routes", "Trajets", "MapPinned", "Gestion des itinéraires à développer.", ["Origine", "Destination", "Type"]),
    modulePage("incidents", "Incidents", "TriangleAlert", "Suivi des incidents à développer.", ["Date", "Gravité", "Véhicule", "État"]),
  ]),
  profile("real-estate", "Immobilier et location", "Immobilier", false, [
    modulePage("properties", "Biens immobiliers", "Building", "Portefeuille de biens à développer.", ["Localité", "Type", "Disponibilité"]),
    modulePage("units", "Lots et unités", "House", "Gestion des unités locatives à développer.", ["Bien", "Type", "État"]),
    modulePage("leases", "Baux et locations", "FileSignature", "Suivi des contrats de location à développer.", ["Échéance", "Bien", "Statut"]),
    modulePage("tenants", "Locataires", "ContactRound", "Dossiers locataires à développer.", ["Recherche", "Bien", "État du bail"]),
    modulePage("property-maintenance", "Entretien", "Wrench", "Suivi de la maintenance immobilière à développer.", ["Bien", "Date", "Priorité", "État"]),
  ]),
  profile("other", "Autre activité", "Profil à configurer", false, [
    modulePage("operations", "Opérations", "PanelsTopLeft", "Choisissez ou faites ajouter des modules propres à cette activité.", ["Période", "Responsable", "État"]),
  ]),
  profile("other-commerce", "Autre activité · Commerce activé", "Profil à configurer", true, [
    ...commerceModules,
    modulePage("operations", "Opérations", "PanelsTopLeft", "Choisissez ou faites ajouter des modules propres à cette activité.", ["Période", "Responsable", "État"]),
  ]),
];

const legacyIds: Record<string, string> = {
  commerce: "retail",
  retail: "retail",
  "commerce de détail et de gros": "retail",
  "commerce de détail": "retail",
  "commerce de gros": "retail",
  services: "professional-services",
  restaurant: "restaurant",
  garage: "garage",
  formation: "education",
  "cabinet médical": "health-clinic",
  "cabinet medical": "health-clinic",
  "cabinet dentaire": "health-clinic",
  "centre de soins": "health-clinic",
  "centre médical": "health-clinic",
  "centre medical": "health-clinic",
  laboratoire: "medical-lab",
  "laboratoire médical": "medical-lab",
  "laboratoire medical": "medical-lab",
  pharmacie: "pharmacy",
  "hébergement touristique": "hospitality",
  "hebergement touristique": "hospitality",
  "services professionnels": "professional-services",
  "agriculture et élevage": "agriculture",
  "agriculture et elevage": "agriculture",
  "fabrication et production": "manufacturing",
  "transport et logistique": "transport",
  "immobilier et location": "real-estate",
  autre: "other",
};

export function normalizeBusinessProfileId(activity?: string | null): string {
  const normalized = (activity ?? "").trim().toLocaleLowerCase("fr-DZ");
  const mapped = legacyIds[normalized] ?? normalized;
  return businessProfiles.some(item => item.id === mapped) ? mapped : "other";
}

export function getBusinessProfile(activity?: string | null): BusinessProfile {
  const id = normalizeBusinessProfileId(activity);
  return businessProfiles.find(item => item.id === id) ?? businessProfiles[businessProfiles.length - 1];
}
