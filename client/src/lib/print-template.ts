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
