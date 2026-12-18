import { beforeAll, expect, test } from "bun:test";
import { initialSelection, type Panel } from "../src/lib/catalogue";
import { createCartLine, type CartLine } from "../src/lib/cart";
import { createLocalWorkerApi } from "../src/lib/worker-api";
import type { Checkout } from "../src/lib/shop-api";

const origin = process.env.SHOP_WORKER_TEST_URL;
if (!origin) throw new Error("Set SHOP_WORKER_TEST_URL to a fresh local test Worker.");

const api = createLocalWorkerApi(origin);
const cartToken = () => crypto.randomUUID().replaceAll("-", "");
const customer = {
  name: "Test Record", email: "worker-integration@example.com", phone: "123456789", company: "",
  address: { street: "Test Street 1", city: "Brno", zip: "602 00" },
};

let products: string[];
beforeAll(async () => {
  const catalogue = await api.readCatalogue(cartToken());
  products = catalogue.products
    .filter(({ id, inventoryStatus }) => /^xxxl-/.test(id) && inventoryStatus === "available")
    .map(({ id }) => id);
  expect(products.length).toBeGreaterThanOrEqual(3);
});

function lineFor(id: string): CartLine {
  const panel: Panel = { id, pattern: id.slice(5), size: "XXXL", sizes: ["XXXL"], widths: [1200], isSet: false, canReverse: false, on: "", off: "" };
  return createCartLine(initialSelection, panel, "BASIC");
}

function checkoutFor(id: string, shipping: Checkout["shipping"] = "pickup"): Checkout {
  return { lines: [lineFor(id)], shipping, customer, discountCode: "", acceptTerms: true };
}

test("catalogue cache does not disclose the first cart's holds to a concurrent cart", async () => {
  const [id] = products;
  const cartA = cartToken();
  const cartB = cartToken();
  const races = await Promise.allSettled([api.hold(cartA, id), api.hold(cartB, id)]);
  expect(races.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  const aWins = races[0].status === "fulfilled";
  const [winner, loser] = aWins ? [cartA, cartB] : [cartB, cartA];
  try {
    const [own, other] = await Promise.all([api.readCatalogue(winner), api.readCatalogue(loser)]);
    expect(own.cartHolds[id]).toBeGreaterThan(0);
    expect(other.cartHolds[id]).toBeUndefined();
    await expect(api.quote(loser, checkoutFor(id))).rejects.toMatchObject({ apiCode: "product_unavailable" });
  } finally {
    await api.release(winner, id);
  }
  expect((await api.hold(loser, id)).holdUntil).toBeGreaterThan(Date.now());
  await api.release(loser, id);
});

test("pickup uses binding totals, one order per idempotency key and recovery after a lost response", async () => {
  const id = products[1];
  const cart = cartToken();
  const checkout = checkoutFor(id);
  await api.hold(cart, id);
  const quote = await api.quote(cart, checkout);
  expect(quote).toMatchObject({ total: 8941900, deposit: 1788380 });
  await expect(api.place(cart, checkout, { ...quote, total: quote.total - 1 }, crypto.randomUUID())).rejects.toMatchObject({ apiCode: "price_changed" });
  const key = crypto.randomUUID();
  expect(await api.recover(cart, key)).toBeNull();
  const [first, second] = await Promise.all([api.place(cart, checkout, quote, key), api.place(cart, checkout, quote, key)]);
  expect(first).toEqual(second);
  expect(first.reference).toMatch(/^ord_[a-f0-9-]+$/);
  expect(first.holdUntil - Date.now()).toBeGreaterThan(29 * 60 * 1000);
  expect(await api.recover(cart, key)).toEqual(first);
  await expect(api.place(cart, { ...checkout, customer: { ...customer, name: "Changed Record" } }, quote, key))
    .rejects.toMatchObject({ apiCode: "checkout_key_conflict" });
});

test("TOPTRANS produces a request and releases the hold without placing an order", async () => {
  const id = products[2];
  const cart = cartToken();
  await api.hold(cart, id);
  const checkout = checkoutFor(id, "toptrans");
  const quote = await api.quote(cart, checkout);
  expect(quote.requestOnly).toBe(true);
  await expect(api.place(cart, checkout, quote, crypto.randomUUID())).rejects.toMatchObject({ apiCode: "shipping_quote_required" });
  await api.request(cart, checkout);
  expect((await api.readCatalogue(cart)).cartHolds[id]).toBeUndefined();
  const other = cartToken();
  expect((await api.hold(other, id)).holdUntil).toBeGreaterThan(Date.now());
  await api.release(other, id);
});

test.skipIf(!process.env.SHOP_TEST_EXPIRED_PRODUCT)("an expired D1 hold can be replaced without affecting other offers", async () => {
  const product = process.env.SHOP_TEST_EXPIRED_PRODUCT!;
  const cart = cartToken();
  const catalog = await api.readCatalogue("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
  expect(catalog.cartHolds[product]).toBeUndefined();
  const newHold = await api.hold(cart, product);
  expect(newHold.holdUntil - newHold.serverTime).toBe(5 * 60 * 1000);
  await api.release(cart, product);
});

test("the 12 base and 9 set prices loaded by D1 match the Decap price list", async () => {
  const { baseGross, setGross, versions, sizes } = await import("@anew/pricing/shop");
  const { includeVat } = await import("@anew/pricing/money");
  const { products } = await api.readCatalogue(cartToken());
  const seen = new Set<string>();
  for (const product of products) {
    if (product.productType === "mounting-kit") continue;
    const size = sizes.find((value) => value === product.size.toLowerCase());
    const set = product.componentSizes.map((value) => {
      const match = sizes.find((size) => size === value.toLowerCase());
      if (!match) throw new Error("Unknown component size");
      return match;
    });
    for (const version of versions) {
      if (!(version in product.prices)) continue;
      const expected = product.productType === "set" ? setGross(set, version) : size && baseGross(size, version);
      expect(includeVat(product.prices[version])).toBe(expected);
      seen.add([product.productType, set.join("-") || size, version].join(":"));
    }
  }
  expect(seen.size).toBe(21);
});

test("SLIM offers a priced mounting kit and standalone kits use the Worker catalogue", async () => {
  const id = products[0];
  const cart = cartToken();
  await api.hold(cart, id);
  try {
    const preset = checkoutFor(id);
    const panel = { ...preset.lines[0], version: "SLIM", mounting: true } as const;
    const withKit = await api.quote(cart, { ...preset, lines: [panel] });
    expect(withKit.total).toBe(6_037_900 + 471_900);
    const kit = { key: "kit-l", productId: null, pattern: "", version: null, dimensions: "", kind: "kit", kitSize: "l", custom: false, gross: null } as const;
    const standalone = await api.quote(cart, { ...preset, lines: [kit] });
    expect(standalone.total).toBeGreaterThan(0);
  } finally {
    await api.release(cart, id);
  }
});
