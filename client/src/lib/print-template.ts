export type PrintTemplate = {
  /** Legacy field retained so existing browser settings remain readable. */
  header: string;
  title: string;
  headerName: string;
  headerSpecialty: string;
  headerPhone: string;
  headerEmail: string;
  headerNameAr: string;
  headerSpecialtyAr: string;
  headerPhoneAr: string;
  headerEmailAr: string;
  footer: string;
  watermark: string;
  watermarkImage?: string;
};
const templateKey = (organizationId: number) => `nexora-print-template-${organizationId}`;
const watermarkKey = (organizationId: number) => `nexora-print-template-${organizationId}-watermark`;
export const defaultMedicalEmblem = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 220"><g fill="#187bb4"><path d="M96 39C71 14 47 15 18 26c19 4 27 17 48 20-22 2-36-5-52-2 19 17 41 23 72 11l13-7V39zm8 0c25-25 49-24 78-13-19 4-27 17-48 20 22 2 36-5 52-2-19 17-41 23-72 11l-13-7V39z"/><circle cx="100" cy="24" r="9"/><path d="M96 32h8v163h-8z"/></g><path d="M100 61c-29 0-30 29 0 29s29 28 0 28-29 28 0 28 29 27 0 27-27 20-13 31" fill="none" stroke="#187bb4" stroke-linecap="round" stroke-width="8"/><path d="M100 61c29 0 30 29 0 29s-29 28 0 28 29 28 0 28-29 27 0 27 27 20 13 31" fill="none" stroke="#187bb4" stroke-linecap="round" stroke-width="4" opacity=".65"/></svg>`)}`;
export const defaultPrintTemplate: PrintTemplate = {
  header: "Cabinet médical",
  title: "Ordonnance Médicale",
  headerName: "",
  headerSpecialty: "",
  headerPhone: "",
  headerEmail: "",
  headerNameAr: "",
  headerSpecialtyAr: "",
  headerPhoneAr: "",
  headerEmailAr: "",
  footer: "",
  watermark: "",
  watermarkImage: "",
};
export function loadPrintTemplate(organizationId: number): PrintTemplate {
  try {
    const stored = JSON.parse(localStorage.getItem(templateKey(organizationId)) || "{}");
    const legacyImage = typeof stored.watermarkImage === "string" ? stored.watermarkImage : "";
    const watermarkImage = localStorage.getItem(watermarkKey(organizationId)) || legacyImage;
    if (legacyImage && !localStorage.getItem(watermarkKey(organizationId))) {
      localStorage.setItem(watermarkKey(organizationId), legacyImage);
    }
    const legacyHeader = stored.header && stored.header !== defaultPrintTemplate.header ? stored.header : "";
    return { ...defaultPrintTemplate, ...stored, headerName: stored.headerName ?? legacyHeader, watermarkImage };
  } catch {
    return defaultPrintTemplate;
  }
}
export function savePrintTemplate(organizationId: number, template: PrintTemplate) {
  const { watermarkImage: _watermarkImage, ...settings } = template;
  localStorage.setItem(templateKey(organizationId), JSON.stringify(settings));
}
export function saveWatermarkImage(organizationId: number, image: string) {
  const key = watermarkKey(organizationId);
  if (image) localStorage.setItem(key, image);
  else localStorage.removeItem(key);
}
