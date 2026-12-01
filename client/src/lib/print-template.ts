export type PrintTemplate = { header: string; footer: string; watermark: string; watermarkImage?: string };
const templateKey = (organizationId: number) => `nexora-print-template-${organizationId}`;
const watermarkKey = (organizationId: number) => `nexora-print-template-${organizationId}-watermark`;
export const defaultPrintTemplate: PrintTemplate = {
  header: "Cabinet médical",
  footer: "Document établi par le professionnel de santé · Signature et cachet",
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
    return { ...defaultPrintTemplate, ...stored, watermarkImage };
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
