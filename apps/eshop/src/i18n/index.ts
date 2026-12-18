import cs from "./cs.json";
import en from "./en.json";

export type Language = "cs" | "en";
export type ShopCopy = typeof cs;

export const translations: Record<Language, ShopCopy> = { cs, en };
