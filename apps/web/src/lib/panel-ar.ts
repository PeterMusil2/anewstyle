/** Shared AR configuration for wall-mounted illuminated panels. */
export const STONE_AR_MODEL_PATH = "/3d/products/Rockfoil_DARKGOLD_AR_vertical_unlit.glb";

export function heroArTextures(category?: "stone" | "mineral") {
  return category === "mineral"
    ? { off: "/images/showcase/Mineral_off.png", on: "/images/showcase/Mineral_on.png" }
    : {
        off: "/images/products/Rockfoil_DARKGOLD_dark_frame.webp",
        on: "/images/products/Rockfoil_DARKGOLD_light_frame.webp",
      };
}

export * from "@anew/ar/panel";
