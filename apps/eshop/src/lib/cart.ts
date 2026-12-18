import type { SizeKey } from "@anew/pricing";
import { includeVat } from "@anew/pricing/money";
import { baseGross, customGross, setGross, type Version } from "@anew/pricing/shop";
import { catalogue, type Panel, type Selection } from "./catalogue";

export type Shipping = "pickup" | "toptrans";

export interface CartLine {
  key: string;
  productId: string | null;
  pattern: string;
  version: Version | null;
  dimensions: string;
  frame?: string;
  reverse?: boolean;
  mounting?: boolean;
  custom: boolean;
  kind: "panel" | "kit";
  gross: number | null;
  holdUntil?: number;
  kitSize?: SizeKey;
}

export function estimatePanel(selection: Selection, product: Panel, version: Version): number | null {
  if (selection.mode === "custom") return customGross(selection.width, selection.height, version);
  if (product.isSet) {
    const price = product.prices?.[version];
    if (Number.isSafeInteger(price) && price! > 0) return includeVat(price! * 100);
    return setGross(product.sizes.map((size) => size.toLowerCase()) as Parameters<typeof setGross>[0], version);
  }
  return baseGross(selection.size, version);
}

export function createCartLine(selection: Selection, product: Panel, version: Version): CartLine {
  const custom = selection.mode === "custom";
  const dimensions = custom
    ? [selection.width, selection.height].join(" × ")
    : [2400, (selection.reverse ? [...product.widths].reverse() : product.widths).join(" + ")].join(" × ");
  const key = custom ? ["custom", product.id, dimensions, version].join(":") : product.id;
  return {
    key, productId: custom ? null : product.id, pattern: product.pattern, version,
    dimensions: dimensions + " mm", custom, kind: "panel", gross: estimatePanel(selection, product, version),
    frame: version === "DELUXE" ? selection.frame : undefined,
    reverse: product.canReverse && selection.reverse,
    mounting: version === "SLIM" && selection.mounting,
  };
}

export const standaloneKit: CartLine = {
  key: "slim-kit", productId: null, pattern: "", version: null, dimensions: "",
  custom: false, kind: "kit", gross: null,
};

export function needsQuoteRequest(lines: readonly CartLine[], shipping: Shipping, serverPricing = false) {
  return shipping === "toptrans" || lines.some((line) => line.custom || (!serverPricing && (line.gross === null || line.mounting)));
}

export function replaceCartLine(lines: readonly CartLine[], line: CartLine) {
  return [...lines.filter((item) => item.key !== line.key
    && (line.productId === null || item.productId !== line.productId)), line];
}

export function hasExpiredHold(lines: readonly CartLine[], now: number) {
  return lines.some((line) => line.productId !== null && (line.holdUntil ?? 0) <= now);
}

export function currentProduct(id: string) {
  return catalogue.find((panel) => panel.id === id);
}
