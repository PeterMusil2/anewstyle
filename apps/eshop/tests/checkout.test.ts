import { describe, expect, test } from "bun:test";
import { catalogue, initialSelection, readSelection, selectionQuery } from "../src/lib/catalogue";
import { createCartLine, hasExpiredHold, needsQuoteRequest, replaceCartLine } from "../src/lib/cart";
import { createDemoApi } from "../src/lib/demo-api";
import { attemptFor, type Checkout, validateCustomer } from "../src/lib/shop-api";
import { translations } from "../src/i18n";

const product = catalogue.find(({ id }) => id === "xxxl-51")!;
const customer = {
  name: "Test User", email: "test@example.com", phone: "123456789", company: "",
  address: { street: "Test 1", city: "Brno", zip: "602 00" },
};

async function setup() {
  let now = 100_000;
  const api = createDemoApi(() => now);
  const hold = await api.hold("A", product.id);
  const line = { ...createCartLine(initialSelection, product, "BASIC"), holdUntil: hold.holdUntil };
  const checkout: Checkout = { lines: [line], shipping: "pickup", customer, discountCode: "", acceptTerms: true };
  return { api, checkout, line, expires: hold.holdUntil, setTime: (value: number) => { now = value; } };
}

describe("catalogue and order demo", () => {
  test("shares valid selections and ignores a version linked to a missing pattern", () => {
    const selection = readSelection(new URLSearchParams("size=XXXL&pattern=51&version=BASIC"));
    expect(selection.pattern).toBe(product.id);
    expect(selectionQuery(selection, product)).toBe("size=XXXL&pattern=51&version=BASIC");
    expect(readSelection(new URLSearchParams("pattern=invalid&version=BASIC")).version).toBeNull();
  });

  test("same stock item updates the basket instead of duplicating it", async () => {
    const { line } = await setup();
    expect(replaceCartLine([line], { ...line, version: "SLIM" })).toEqual([{ ...line, version: "SLIM" }]);
  });

  test("a pickup order survives a lost response and concurrent resend", async () => {
    const { api, checkout } = await setup();
    const quote = await api.quote("A", checkout);
    expect(quote).toMatchObject({ total: 8941900, deposit: 1788380 });
    const [order, retry] = await Promise.all([api.place("A", checkout, quote, "first"), api.place("A", checkout, quote, "first")]);
    expect(retry).toEqual(order);
    expect(await api.recover("A", "first")).toEqual(order);
    expect(await api.recover("B", "first")).toBeNull();
    await expect(api.place("A", { ...checkout, discountCode: "changed" }, quote, "first")).rejects.toMatchObject({ code: "checkout_key_conflict" });
  });

  test("a stale quote or omitted consent cannot place an order", async () => {
    const { api, checkout } = await setup();
    const quote = await api.quote("A", checkout);
    await expect(api.place("A", checkout, { ...quote, total: quote.total - 1 }, "stale")).rejects.toMatchObject({ code: "price_changed" });
    await expect(api.place("A", { ...checkout, acceptTerms: false }, quote, "unchecked")).rejects.toMatchObject({ code: "invalid_checkout" });
  });

  test("one reservation per piece, owned by a cart, and the next cart can acquire after expiry", async () => {
    const { api, checkout, line, expires, setTime } = await setup();
    await expect(api.hold("B", product.id)).rejects.toMatchObject({ code: "product_unavailable" });
    await api.release("B", product.id);
    expect((await api.hold("A", product.id)).holdUntil).toBe(expires);
    setTime(expires);
    expect(hasExpiredHold([line], expires)).toBe(true);
    await expect(api.quote("A", checkout)).rejects.toMatchObject({ code: "product_unavailable" });
    expect((await api.hold("B", product.id)).holdUntil).toBeGreaterThan(expires);
  });

  test("TOPTRANS and custom sizes request a quote and release basket holds", async () => {
    const { api, checkout } = await setup();
    const freight = { ...checkout, shipping: "toptrans" } as const;
    expect(needsQuoteRequest(freight.lines, "toptrans")).toBe(true);
    expect(needsQuoteRequest([{ ...freight.lines[0], custom: true }], "pickup")).toBe(true);
    await expect(api.quote("A", freight)).rejects.toMatchObject({ code: "invalid_checkout" });
    await api.request("A", freight);
    expect((await api.hold("B", product.id)).holdUntil).toBeGreaterThan(0);
  });

  test("attempt storage has an idempotency key and payload hash, without contact details", async () => {
    const { api, checkout } = await setup();
    const quote = await api.quote("A", checkout);
    const store = new Map<string, string>();
    const storage = { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value); } };
    const first = await attemptFor(storage, "checkout", checkout, quote);
    expect(await attemptFor(storage, "checkout", checkout, quote)).toBe(first);
    expect(store.get("checkout")).not.toContain(customer.email);
    await expect(attemptFor(storage, "checkout", { ...checkout, customer: { ...customer, name: "other" } }, quote)).rejects.toThrow("Recover");
  });

  test("bilingual labels have matching keys and shipping-specific validation", () => {
    expect(Object.keys(translations.cs).sort()).toEqual(Object.keys(translations.en).sort());
    const noAddress = { ...customer, address: { street: "", city: "", zip: "" } };
    expect(validateCustomer(noAddress, "pickup")).toEqual([]);
    expect(validateCustomer(noAddress, "toptrans")).toEqual(["street", "city", "zip"]);
  });
});
