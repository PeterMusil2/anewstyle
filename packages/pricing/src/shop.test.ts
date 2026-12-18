import { describe, expect, test } from "bun:test";
import { baseGross, customGross, setGross, versions, sizes } from "./shop";
import { includeVat } from "./money";

const net = [
  [18600, 26950, 35300, 49900],
  [25900, 37950, 50300, 73900],
  [29800, 42800, 55900, 78900],
];
const threeMetre = [
  [29760, 43120, 56480, 79840],
  [41440, 60720, 80480, 118240],
  [47680, 68480, 89440, 126240],
];

describe("published panel prices", () => {
  for (const [versionIndex, version] of versions.entries()) {
    test(version + " standard and custom tiers match the existing store", () => {
      for (const [sizeIndex, size] of sizes.entries()) {
        const short = [400, 600, 800, 1200][sizeIndex];
        expect(baseGross(size, version)).toBe(net[versionIndex][sizeIndex] * 121);
        expect(customGross(short, 1200, version)).toBe(baseGross(size, version));
        expect(customGross(2400, short, version)).toBe(baseGross(size, version));
        expect(customGross(short, 3000, version)).toBe(threeMetre[versionIndex][sizeIndex] * 121);
      }
    });
  }

  test("manual pricing outside supported dimensions", () => {
    for (const [width, height] of [[400, 1199], [400, 2401], [400, 3001], [1201, 1500], [0, 1200], [300.5, 1200]]) {
      expect(customGross(width, height, "SLIM")).toBeNull();
    }
  });

  test("reversing a set retains its price and unknown sets are manual", () => {
    expect(setGross(["xl", "l"], "BASIC")).toBe(setGross(["l", "xl"], "BASIC"));
    expect(setGross(["xxxl", "xxxl", "xxxl"], "BASIC")).toBeNull();
  });

  test("VAT rounds in integer haléře", () => {
    expect(includeVat(3)).toBe(4);
    expect(() => includeVat(-1)).toThrow(RangeError);
    expect(() => includeVat(3.5)).toThrow(RangeError);
  });
});

test("price sync is repeatable and leaves shipping, kits and existing orders alone", async () => {
  const { Database } = await import("bun:sqlite");
  const { priceSyncSql } = await import("./sync-d1");
  const database = new Database(":memory:");
  try {
    database.exec([
      "CREATE TABLE products (id TEXT, product_type TEXT, size TEXT, component_sizes_json TEXT)",
      "CREATE TABLE product_variants (product_id TEXT, version TEXT, net_price_halere INTEGER, updated_at INTEGER)",
      "CREATE TABLE orders (id TEXT, price_halere INTEGER)",
      "CREATE TABLE shipping_rates (rate_halere INTEGER)",
      "INSERT INTO products VALUES ('l-51', 'panel', 'L', '[]'), ('kit-l', 'mounting-kit', 'L', '[]'), ('set-lll', 'set', 'XXXL', '[\"L\", \"L\", \"L\"]')",
      "INSERT INTO product_variants VALUES ('l-51', 'SLIM', 1, 0), ('kit-l', 'SLIM', 42, 0), ('set-lll', 'SLIM', 2, 0)",
      "INSERT INTO orders VALUES ('order-1', 12345)",
      "INSERT INTO shipping_rates VALUES (4000)",
    ].join(";\n"));
    database.exec(priceSyncSql());
    expect(database.query("SELECT net_price_halere FROM product_variants ORDER BY product_id").values()).toEqual([[42], [1860000], [5430000]]);
    expect(database.query("SELECT price_halere FROM orders").values()).toEqual([[12345]]);
    expect(database.query("SELECT rate_halere FROM shipping_rates").values()).toEqual([[4000]]);
    database.exec(priceSyncSql());
    expect(database.query("SELECT changes()").values()).toEqual([[0]]);
  } finally {
    database.close();
  }
});
