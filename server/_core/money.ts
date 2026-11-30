// Exact decimal arithmetic for money and quantities (no floating point).
// Amounts are handled as BigInt in minor units: cents (scale 2) and milli-units (scale 3).

export function parseScaled(value: string | number, scale: number): bigint {
  const text = String(value).trim();
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(text);
  if (!match) throw new Error(`Valeur décimale invalide: ${text}`);
  const [, sign, whole, fraction = ""] = match;
  if (fraction.length > scale && /[1-9]/.test(fraction.slice(scale))) {
    throw new Error(`Trop de décimales (maximum ${scale}): ${text}`);
  }
  const digits = BigInt(whole + fraction.padEnd(scale, "0").slice(0, scale));
  return sign === "-" ? -digits : digits;
}

export function formatScaled(value: bigint, scale: number): string {
  const negative = value < 0n;
  const digits = (negative ? -value : value).toString().padStart(scale + 1, "0");
  const whole = digits.slice(0, digits.length - scale);
  const fraction = digits.slice(digits.length - scale);
  return `${negative ? "-" : ""}${whole}${scale > 0 ? `.${fraction}` : ""}`;
}

export const toCents = (value: string | number): bigint => parseScaled(value, 2);
export const toMilli = (value: string | number): bigint => parseScaled(value, 3);
export const formatCents = (value: bigint): string => formatScaled(value, 2);
export const formatMilli = (value: bigint): string => formatScaled(value, 3);

/** Line total = unit price × quantity, rounded half up to the cent (non-negative inputs). */
export function lineTotalCents(unitPriceCents: bigint, quantityMilli: bigint): bigint {
  if (unitPriceCents < 0n || quantityMilli < 0n) throw new Error("Montant ou quantité négatif");
  return (unitPriceCents * quantityMilli + 500n) / 1000n;
}

/** Sequential, per-organization, per-year invoice number: NX-2026-000042. */
export const INVOICE_SEQUENCE_DIGITS = 6;
export function invoicePrefix(year: number): string {
  return `NX-${year}-`;
}
export function formatInvoiceNumber(year: number, sequence: number): string {
  return `${invoicePrefix(year)}${String(sequence).padStart(INVOICE_SEQUENCE_DIGITS, "0")}`;
}
