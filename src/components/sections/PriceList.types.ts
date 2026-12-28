export interface Price {
  l: string;
  xl: string;
  xxl: string;
  xxxl: string;
}

interface Product {
  title: string;
  /** Short pitch shown under the version name, per language. */
  tagline?: Record<"cs" | "en", string>;
  /** Material-specific pitch for mineral panels, per language. */
  taglineMineral?: Record<"cs" | "en", string>;
  prices: Price;
  setPriceNote?: Record<"cs" | "en", string>;
  price?: string; // Optional property to hold the selected price
  features: Record<string, boolean>;
}

interface PanelSet {
  label?: string;
  heightMm?: number;
  panels: (keyof Price)[];
  prices: Record<string, number>;
}

export interface PricesData {
  products: Product[];
  stoneSets?: PanelSet[];
  mineralSets?: PanelSet[];
  /** Added to every version's price for mineral panels, per size (Kč without VAT). */
  mineralSurcharge?: Price;
}
