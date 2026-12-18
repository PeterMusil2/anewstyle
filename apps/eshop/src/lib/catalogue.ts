import reference from "./catalogue-reference.json";
import type { SizeKey } from "@anew/pricing";
import { sizes, type Version } from "@anew/pricing/shop";

export interface Panel {
  id: string;
  pattern: string;
  size: string;
  sizes: readonly string[];
  widths: readonly number[];
  isSet: boolean;
  canReverse: boolean;
  on: string;
  off: string;
  prices?: Partial<Record<Version, number>>;
}

export const catalogue: readonly Panel[] = reference;
export const publicShopOrigin = "https://eshop.anewstyle.cz/";
export const publicWebOrigin = "https://anewstyle.cz/";

export type Mode = "panel" | "set" | "custom";

export interface Selection {
  mode: Mode;
  size: SizeKey;
  set: string;
  pattern: string | null;
  version: Version | null;
  width: number;
  height: number;
  frame: string;
  reverse: boolean;
  mounting: boolean;
}

export const initialSelection: Selection = {
  mode: "panel", size: "xxxl", set: "", pattern: null, version: null,
  width: 400, height: 2400, frame: "9005", reverse: false, mounting: false,
};

export function panelSku(panel: Panel) {
  return panel.sizes.join("+");
}

export function matchesSelection(panel: Panel, selection: Selection) {
  if (selection.mode === "custom") return !panel.isSet && panel.size.toLowerCase() === selection.size;
  if (selection.mode === "set") return panel.isSet && panelSku(panel) === selection.set;
  return !panel.isSet && panel.size.toLowerCase() === selection.size;
}

export function readSelection(query: URLSearchParams, panels: readonly Panel[] = catalogue): Selection {
  const size = sizes.find((value) => value === query.get("size")?.toLowerCase()) ?? initialSelection.size;
  const pattern = query.get("pattern");
  const mode = query.get("mode") === "set" ? "set" : query.get("mode") === "custom" ? "custom" : "panel";
  const set = query.get("set") ?? "";
  const selection = { ...initialSelection, mode, size, set } satisfies Selection;
  const panel = panels.find((item) => item.pattern.toLowerCase() === pattern?.toLowerCase() && matchesSelection(item, selection));
  const version = query.get("version")?.toUpperCase();
  return { ...selection, pattern: panel?.id ?? null,
    version: panel && (version === "SLIM" || version === "BASIC" || version === "DELUXE") ? version : null };
}

export function selectionQuery(selection: Selection, panel: Panel | undefined) {
  const query = new URLSearchParams({ size: selection.size.toUpperCase() });
  if (selection.mode !== "panel") query.set("mode", selection.mode);
  if (selection.mode === "set") query.set("set", selection.set);
  if (panel) query.set("pattern", panel.pattern);
  if (selection.version) query.set("version", selection.version);
  return query.toString();
}
