import prices from "@anew/content/prices.json";
import type { PricesData } from "@anew/content/prices.types";
import { includeVat } from "./money";
import { PANEL_WIDTH_MM, priceFor, type SizeKey } from "./website";

export const versions = ["SLIM", "BASIC", "DELUXE"] as const;
export type Version = typeof versions[number];
export const sizes = ["l", "xl", "xxl", "xxxl"] as const;
export const panelLengthMm = 2400;
export const panelWidthMm = PANEL_WIDTH_MM;

const priceData = prices as PricesData;
const byVersion = new Map(priceData.products.map((product) => [product.title, product]));

export function baseGross(size: SizeKey, version: Version) {
  const product = byVersion.get(version);
  if (!product) throw new RangeError("Unknown panel version");
  return includeVat(priceFor(product, size, "stone") * 100);
}

export function setGross(panels: readonly SizeKey[], version: Version) {
  const canonical = [...panels].sort((a, b) => panelWidthMm[a] - panelWidthMm[b]).join("-");
  const set = priceData.stoneSets?.find(({ panels }) =>
    [...panels].sort((a, b) => panelWidthMm[a] - panelWidthMm[b]).join("-") === canonical,
  );
  const net = set?.prices[version];
  return net !== undefined && net > 0 ? includeVat(net * 100) : null;
}

export function customGross(widthMm: number, heightMm: number, version: Version) {
  if (!Number.isInteger(widthMm) || !Number.isInteger(heightMm) || widthMm < 1 || heightMm < 1) return null;
  const shorter = Math.min(widthMm, heightMm);
  const longer = Math.max(widthMm, heightMm);
  const tier = sizes.find((size) => shorter <= panelWidthMm[size]);
  if (!tier || longer < 1200 || (longer > 2400 && longer !== 3000)) return null;

  // All twelve 3-metre prices in the current storefront are 160% of the standard tier.
  const gross = baseGross(tier, version);
  return longer === 3000 ? gross * 8 / 5 : gross;
}
