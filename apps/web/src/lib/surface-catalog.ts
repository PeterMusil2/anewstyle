import { createHash } from "node:crypto";
import products from "@anew/content/products.json";
import { mineralPatternCode } from "./pattern-fan";

const productImage = (value: string) => /^(\/|https?:)/.test(value) ? value : `/images/products/${value}`;

const patternId = (category: string, ...values: string[]) => {
  const hash = createHash("sha256").update(JSON.stringify(values)).digest("hex").slice(0, 12);
  return `${category}-${hash}`;
};

export const stoneSurfaces = products.items.map((product) => {
  const on = productImage(product.imgLight);
  // For some legacy entries imgDark is a photo of a lit set. imgFrame is OFF.
  const off = productImage(product.imgFrame || product.imgDark || product.imgLight);
  return {
    id: patternId("stone", product.title, on, off),
    category: "stone" as const,
    title: product.title,
    on,
    off,
  };
});

export const mineralSurfaces = products.mineral.map((pattern, index) => {
  const code = mineralPatternCode(pattern.code, index);
  const title = pattern.title?.trim() ?? "";
  return {
    id: patternId("mineral", pattern.code, title, pattern.image),
    category: "mineral" as const,
    code,
    title,
    label: [code, title].filter(Boolean).join(" · "),
    on: pattern.image,
    off: pattern.image,
  };
});

export const surfaces = [...stoneSurfaces, ...mineralSurfaces];
export type SurfacePattern = (typeof surfaces)[number];
