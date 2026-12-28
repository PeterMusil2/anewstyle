/**
 * Shared price calculations for the website and machine-readable site data.
 * The CMS price file stores prices as localized strings, so parse them once
 * here and keep the mineral surcharge in that same file as the source of truth.
 */
import prices from "../data/prices.json";
import type { Price, PricesData } from "../components/sections/PriceList.types";

export type PanelCategory = "stone" | "mineral";
export type SizeKey = keyof Price;

/** Feature labels which differ between stone and mineral panels. */
export const MINERAL_FEATURE_KEYS = new Set(["1", "2", "4"]);

const pricesData = prices as PricesData;

const parsePrice = (value: string): number => Number(value.replace(/\s/g, ""));

export const PANEL_WIDTH_MM: Record<SizeKey, number> = { l: 400, xl: 600, xxl: 800, xxxl: 1200 };
export const PANEL_HEIGHT_MM = 2400;

/** The two squares share a portrait decor, with one square above the other. */
function panelSetLayout(panels: readonly SizeKey[], heightMm: number) {
  const widths = panels.map((size) => PANEL_WIDTH_MM[size]);
  const stacked = widths.length === 2 && widths.every((width) => width === heightMm);
  return {
    stacked,
    widthMm: stacked ? widths[0] : widths.reduce((total, width) => total + width, 0),
    totalHeightMm: stacked ? heightMm * panels.length : heightMm,
  };
}

/** Positions of the internal joins along the division axis, in percent. */
export function stoneSetSeams(panels: readonly SizeKey[]): number[] {
  const total = panels.reduce((width, size) => width + PANEL_WIDTH_MM[size], 0);
  let offset = 0;
  return panels.slice(0, -1).map((size) => {
    offset += PANEL_WIDTH_MM[size];
    return offset / total * 100;
  });
}

/** A set price is the price of the whole composition, not a unit price. */
export function getPanelSets(lang: "cs" | "en", category: PanelCategory) {
  const sets = category === "mineral" ? pricesData.mineralSets : pricesData.stoneSets;
  return (sets ?? []).map(({ label, heightMm = PANEL_HEIGHT_MM, panels, prices: setPrices }) => ({
    id: heightMm === PANEL_HEIGHT_MM ? panels.join("-") : `${panels.join("-")}-${heightMm}`,
    label: label?.trim() || panels.map((size) => size.toUpperCase()).join("/"),
    heightMm,
    ...panelSetLayout(panels, heightMm),
    panels,
    prices: pricesData.products.flatMap((product) => {
      const net = setPrices[product.title];
      if (!(net > 0)) return [];
      return [{
        version: product.title,
        priceExclVat: net,
        priceInclVat: Math.round(net * 1.21),
        note: product.setPriceNote?.[lang],
      }];
    }),
  })).filter((set) => set.prices.length > 0);
}

export const getStonePanelSets = (lang: "cs" | "en") => getPanelSets(lang, "stone");

/** Mineral surcharge in CZK excluding VAT, configured per size in prices.json. */
export function mineralSurcharge(size: SizeKey): number {
  const surcharge = pricesData.mineralSurcharge?.[size];
  return surcharge ? parsePrice(surcharge) : 0;
}

/** Price in CZK excluding VAT for one version, size, and panel category. */
export function priceFor(
  product: { prices: Price },
  size: SizeKey,
  category: PanelCategory,
): number {
  const stonePrice = parsePrice(product.prices[size]);
  return stonePrice + (category === "mineral" ? mineralSurcharge(size) : 0);
}
