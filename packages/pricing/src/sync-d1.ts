import prices from "@anew/content/prices.json";
import type { PricesData } from "@anew/content/prices.types";
import { sizes, versions } from "./shop";
import { priceFor } from "./website";

export function priceSyncSql(content: PricesData = prices as PricesData) {
  const values: string[] = [];
  function addPrice(sku: string, version: string, netCzk: number) {
    const halere = Math.round(netCzk * 100);
    if (!Number.isSafeInteger(halere) || halere <= 0) throw new RangeError("Invalid price for " + sku + " " + version);
    values.push("('" + sku.replaceAll("'", "''") + "', '" + version + "', " + halere + ")");
  }

  for (const version of versions) {
    const product = content.products.find((item) => item.title === version);
    if (!product) throw new Error("Missing price list version: " + version);
    for (const size of sizes) addPrice("panel:" + size.toUpperCase(), version, priceFor(product, size, "stone"));
  }
  for (const set of content.stoneSets ?? []) {
    const composition = JSON.stringify(set.panels.map((size) => size.toUpperCase()));
    for (const version of versions) {
      if (set.prices[version] !== undefined) addPrice("set:" + composition, version, set.prices[version]);
    }
  }

  // One update statement applies all catalogue prices atomically. Quotes,
  // order items, mounting kits and shipping retain their own stored values.
  return [
    "WITH cms_price(sku, version, net_price_halere) AS (VALUES",
    "  " + values.join(",\n  "),
    "), matching_price AS (",
    "  SELECT products.id AS product_id, cms_price.version, cms_price.net_price_halere",
    "  FROM products JOIN cms_price ON cms_price.sku = CASE products.product_type",
    "    WHEN 'panel' THEN 'panel:' || products.size",
    "    WHEN 'set' THEN 'set:' || json(products.component_sizes_json)",
    "  END",
    ")",
    "UPDATE product_variants AS variant",
    "SET net_price_halere = matching_price.net_price_halere, updated_at = unixepoch()",
    "FROM matching_price",
    "WHERE variant.product_id = matching_price.product_id",
    "  AND variant.version = matching_price.version",
    "  AND variant.net_price_halere <> matching_price.net_price_halere;",
  ].join("\n");
}

if (import.meta.main) console.log(priceSyncSql());
