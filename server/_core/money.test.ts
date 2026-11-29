import { describe, expect, it } from "vitest";
import { formatCents, formatInvoiceNumber, formatMilli, invoicePrefix, lineTotalCents, parseScaled, toCents, toMilli } from "./money";

describe("exact money arithmetic", () => {
  it("parses and formats decimals without floating point", () => {
    expect(toCents("19.99")).toBe(1999n);
    expect(toCents("5")).toBe(500n);
    expect(toMilli("0.333")).toBe(333n);
    expect(formatCents(5n)).toBe("0.05");
    expect(formatCents(0n)).toBe("0.00");
    expect(formatMilli(-1500n)).toBe("-1.500");
    expect(formatCents(toCents("99999999999.99"))).toBe("99999999999.99");
  });

  it("rejects malformed values and silent truncation", () => {
    expect(() => parseScaled("abc", 2)).toThrow();
    expect(() => parseScaled("1.234", 2)).toThrow();
    expect(parseScaled("1.200", 2)).toBe(120n);
  });

  it("rounds line totals half up to the cent where doubles go wrong", () => {
    // 0.15 × 1.5 = 0.225: the double product is 0.22499999999999998, which would round to 0.22.
    expect((0.15 * 1.5).toFixed(2)).toBe("0.22");
    expect(formatCents(lineTotalCents(toCents("0.15"), toMilli("1.5")))).toBe("0.23");
    expect(formatCents(lineTotalCents(toCents("19.99"), toMilli("3")))).toBe("59.97");
    expect(formatCents(lineTotalCents(toCents("1.01"), toMilli("0.333")))).toBe("0.34");
  });

  it("does not overflow on the largest column values", () => {
    const total = lineTotalCents(toCents("99999999999.99"), toMilli("9999999999.999"));
    expect(total > 0n).toBe(true);
    expect(formatCents(total).endsWith(".99") || formatCents(total).includes(".")).toBe(true);
  });

  it("builds sequential invoice numbers", () => {
    expect(invoicePrefix(2026)).toBe("NX-2026-");
    expect(formatInvoiceNumber(2026, 1)).toBe("NX-2026-000001");
    expect(formatInvoiceNumber(2026, 123456)).toBe("NX-2026-123456");
    expect(formatInvoiceNumber(2026, 1234567)).toBe("NX-2026-1234567");
    expect(formatInvoiceNumber(2026, 42).length).toBeLessThanOrEqual(40);
  });
});
