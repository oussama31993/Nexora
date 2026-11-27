import { describe, expect, it } from "vitest";
import { businessProfiles, getBusinessProfile, normalizeBusinessProfileId } from "./business-profiles";

describe("business profiles", () => {
  it("offers the 14 reference business families plus an extensible other profile", () => {
    expect(businessProfiles).toHaveLength(16);
    expect(businessProfiles.at(-2)?.id).toBe("other");
    expect(businessProfiles.at(-1)?.id).toBe("other-commerce");
  });

  it("keeps healthcare vocabulary and tabs separate from generic Commerce", () => {
    const clinic = getBusinessProfile("health-clinic");
    const laboratory = getBusinessProfile("medical-lab");
    for (const profile of [clinic, laboratory]) {
      expect(profile.commerce).toBe(false);
      expect(profile.modules.map(item => item.id)).not.toContain("sales");
      expect(profile.modules.map(item => item.id)).not.toContain("customers");
      expect(profile.modules.map(item => item.id)).not.toContain("products");
    }
    expect(clinic.modules.map(item => item.label)).toContain("Patients");
    expect(clinic.modules.map(item => item.label)).toContain("Ordonnances");
    expect(laboratory.modules.map(item => item.label)).toContain("Échantillons");
    expect(laboratory.modules.map(item => item.label)).toContain("Résultats");
  });

  it("marks patient, appointment, consultation, prescription and care-history workflows available", () => {
    const clinic = getBusinessProfile("health-clinic");
    const available = clinic.modules.filter(item => item.id.startsWith("module:") && item.available).map(item => item.id);
    expect(available).toEqual(["module:patients", "module:appointments", "module:consultations", "module:prescriptions", "module:care-records"]);
    expect(clinic.modules.find(item => item.id === "module:prescriptions")?.description).toContain("modifier");
    expect(clinic.modules.find(item => item.id === "module:care-records")?.description).toContain("chronologique");
  });

  it("keeps sales and stock for profiles that use commercial operations", () => {
    for (const id of ["retail", "pharmacy", "restaurant"]) {
      const profile = getBusinessProfile(id);
      expect(profile.commerce).toBe(true);
      expect(profile.modules.map(item => item.id)).toEqual(expect.arrayContaining(["sales", "customers", "products"]));
    }
  });

  it("normalizes legacy labels and sends unknown activities to a safe profile", () => {
    expect(normalizeBusinessProfileId("Commerce")).toBe("retail");
    expect(normalizeBusinessProfileId("Cabinet médical")).toBe("health-clinic");
    expect(normalizeBusinessProfileId("Laboratoire médical")).toBe("medical-lab");
    expect(getBusinessProfile("Mon activité particulière").commerce).toBe(false);
    expect(getBusinessProfile("other-commerce").commerce).toBe(true);
  });

  it("declares contextual filter facets for each specialized workspace", () => {
    const appointments = getBusinessProfile("health-clinic").modules.find(item => item.id === "module:appointments");
    const stock = getBusinessProfile("retail").modules.find(item => item.id === "products");
    expect(appointments?.filters).toEqual(expect.arrayContaining(["Praticien", "Statut"]));
    expect(stock?.filters).toEqual(expect.arrayContaining(["Catégorie", "État du stock"]));
  });
});
