export type SaleProductLookup = {
  id: number;
  name: string;
  sku?: string | null;
};

function normalize(value: string) {
  return value.trim().toLocaleLowerCase();
}

/** Search by visible product label or stored SKU/barcode text. */
export function searchSaleProducts<T extends SaleProductLookup>(products: T[], query: string): T[] {
  const term = normalize(query);
  if (!term) return [];
  return products.filter(product =>
    normalize(product.name).includes(term) || Boolean(product.sku && normalize(product.sku).includes(term)),
  );
}

/** Scanners behave like keyboards: an exact SKU/QR text followed by Enter adds the product. */
export function findSaleProductByCode<T extends SaleProductLookup>(products: T[], code: string): T | undefined {
  const term = normalize(code);
  if (!term) return undefined;
  return products.find(product => Boolean(product.sku && normalize(product.sku) === term));
}
