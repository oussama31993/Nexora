export type PrintTemplate = { header: string; footer: string; watermark: string };
export const defaultPrintTemplate: PrintTemplate = { header: "Cabinet médical", footer: "Document établi par le professionnel de santé · Signature et cachet", watermark: "" };
export function loadPrintTemplate(organizationId: number): PrintTemplate {
  try { return { ...defaultPrintTemplate, ...JSON.parse(localStorage.getItem(`nexora-print-template-${organizationId}`) || "{}") }; }
  catch { return defaultPrintTemplate; }
}
export function savePrintTemplate(organizationId: number, template: PrintTemplate) {
  localStorage.setItem(`nexora-print-template-${organizationId}`, JSON.stringify(template));
}
