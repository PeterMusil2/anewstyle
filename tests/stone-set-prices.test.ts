import { describe, expect, test } from "bun:test";
import prices from "../src/data/prices.json";
import { getPanelSets, PANEL_WIDTH_MM, stoneSetSeams } from "../src/lib/prices";
import { getSiteData } from "../src/lib/site-data";
import { panelPageStructuredData } from "../src/lib/structured-data";

describe("panel set prices", () => {
  test("puts joins at cumulative panel widths across one continuous decor", () => {
    expect(stoneSetSeams(["l", "l", "l"]).map(Math.round)).toEqual([33, 67]);
    expect(stoneSetSeams(["xl", "xl"])).toEqual([50]);
    expect(stoneSetSeams(["l", "xxl"])[0]).toBeCloseTo(100 / 3);
  });
  test("identifies each set in the collapsed CMS list by its catalog name", () => {
    for (const category of ["stone", "mineral"] as const) {
      const entries = category === "stone" ? prices.stoneSets : prices.mineralSets;
      const names = entries.map((entry) => entry.label?.trim());
      expect(names.every(Boolean)).toBe(true);
      expect(new Set(names).size).toBe(entries.length);
      expect(names).toEqual(getPanelSets("cs", category).map((set) => set.label));
    }
  });

  test("uses the CMS set totals per version and calculates VAT", () => {
    for (const category of ["stone", "mineral"] as const) {
      const sets = getPanelSets("cs", category);
      const sourceSets = category === "stone" ? prices.stoneSets : prices.mineralSets;
      expect(sets).toHaveLength(sourceSets.length);
      expect(new Set(sets.map((set) => set.id)).size).toBe(sets.length);
      for (const [index, set] of sets.entries()) {
        const source = sourceSets[index];
        expect(set.panels.length).toBeGreaterThanOrEqual(2);
        expect(set.label).toBe(source.label ?? source.panels.map((size) => size.toUpperCase()).join("/"));
        expect(set.prices.map((price) => price.version)).toEqual(prices.products.map((product) => product.title));
        for (const price of set.prices) {
          expect(price.priceExclVat).toBe(source.prices[price.version as keyof typeof source.prices]);
          expect(price.priceInclVat).toBe(Math.round(price.priceExclVat * 1.21));
        }
      }
    }
  });

  test("stacks only SQUARE DUO and splits the portrait decor halfway up", () => {
    for (const category of ["stone", "mineral"] as const) {
      const sets = getPanelSets("cs", category);
      expect(sets.filter((set) => set.stacked).map((set) => set.label)).toEqual(["SQUARE DUO"]);
      const duo = sets.find((set) => set.stacked)!;
      expect(duo.widthMm).toBe(1200);
      expect(duo.totalHeightMm).toBe(2400);
      expect(stoneSetSeams(duo.panels)).toEqual([50]);
      for (const set of sets.filter((set) => !set.stacked)) {
        expect(set.widthMm).toBe(1200);
        expect(set.totalHeightMm).toBe(set.heightMm);
      }
    }
  });

  test("offers two square panels and the approved three workbook prices in both materials", () => {
    for (const [category, expected] of [
      ["stone", [52400, 73900, 82600]],
      ["mineral", [62400, 83900, 92600]],
    ] as const) {
      for (const lang of ["cs", "en"] as const) {
        const square = getPanelSets(lang, category).find((set) => set.label === "SQUARE DUO");
        expect(square?.heightMm).toBe(1200);
        expect(square?.panels.map((panel) => PANEL_WIDTH_MM[panel])).toEqual([1200, 1200]);
        expect(square?.prices.map((price) => price.priceExclVat)).toEqual([...expected]);
        expect(square?.prices.map((price) => price.version)).toEqual(["SLIM", "BASIC", "DELUXE"]);
      }
    }
    expect(getPanelSets("cs", "mineral").map((set) => set.label)).toEqual(["L/L/L", "XL/XL", "L/XXL", "SQUARE DUO"]);
  });

  test("exposes whole-set prices separately from single-panel offers", () => {
    expect(getSiteData("cs").stoneSets).toEqual(getPanelSets("cs", "stone"));
    expect(getSiteData("cs").mineralSets).toEqual(getPanelSets("cs", "mineral"));
    const url = "https://anewstyle.cz/svitici-kamenne-panely/";
    const setOffers = (category: "stone" | "mineral") => panelPageStructuredData("cs", url, category)
      .filter((item) => String(item["@id"]).startsWith(`${url}#set-`));
    expect(setOffers("stone")).toHaveLength(prices.stoneSets.length * prices.products.length);
    expect(setOffers("mineral")).toHaveLength(prices.mineralSets.length * prices.products.length);
  });

  test("gives every product a crawlable image, description and available offer", () => {
    const url = "https://anewstyle.cz/svitici-kamenne-panely/";
    const productGraphs = [
      panelPageStructuredData("cs", url, "stone"),
      panelPageStructuredData("en", url, "stone"),
      panelPageStructuredData("cs", url, "mineral"),
      panelPageStructuredData("en", url, "mineral"),
    ];

    for (const graph of productGraphs) {
      const products = graph.filter((item) => item["@type"] === "Product");
      expect(products.length).toBeGreaterThan(0);

      for (const product of products) {
        expect(String(product.image)).toMatch(/^https:\/\/anewstyle\.cz\//);
        expect(String(product.description).trim().length).toBeGreaterThan(0);

        const offerContainer = product.offers as Record<string, unknown>;
        const offers = Array.isArray(offerContainer.offers)
          ? offerContainer.offers as Record<string, unknown>[]
          : [offerContainer];
        expect(offers.length).toBeGreaterThan(0);
        for (const offer of offers) {
          expect(offer.availability).toBe("https://schema.org/InStock");
          expect(offer.itemCondition).toBe("https://schema.org/NewCondition");
        }
      }
    }
  });
});
