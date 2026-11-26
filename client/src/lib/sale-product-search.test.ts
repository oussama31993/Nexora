import { describe, expect, it } from "vitest";
import { findSaleProductByCode, searchSaleProducts } from "./sale-product-search";

const products = [
  { id: 1, name: "Savon d'Alep", sku: "ALP-001" },
  { id: 2, name: "Huile d'olive", sku: "QR:OLIVE-22" },
  { id: 3, name: "Savon liquide", sku: null },
];

describe("sale product lookup", () => {
  it("searches labels and references without case sensitivity", () => {
    expect(searchSaleProducts(products, "SAVON").map(product => product.id)).toEqual([1, 3]);
    expect(searchSaleProducts(products, "alp-00").map(product => product.id)).toEqual([1]);
    expect(searchSaleProducts(products, "")).toEqual([]);
  });

  it("resolves an exact scanned or manually entered code only", () => {
    expect(findSaleProductByCode(products, " qr:olive-22 ")?.id).toBe(2);
    expect(findSaleProductByCode(products, "olive")).toBeUndefined();
  });
});
