import { currentProduct, needsQuoteRequest } from "./cart";
import { quoteFingerprint, ShopError, validateCustomer, type Checkout, type Quote, type Receipt, type ShopApi } from "./shop-api";

const CART_HOLD_MS = 5 * 60 * 1000;
const PAYMENT_HOLD_MS = 30 * 60 * 1000;

interface Hold { cart: string; expires: number; ordered: boolean }
interface Order { cart: string; payload: string; receipt: Receipt }

export function createDemoApi(now = Date.now): ShopApi {
  const holds = new Map<string, Hold>();
  const orders = new Map<string, Order>();

  function release(cart: string, product: string) {
    const hold = holds.get(product);
    if (hold?.cart === cart && !hold.ordered) holds.delete(product);
  }

  function quote(cart: string, checkout: Checkout) {
    if (!checkout.lines.length || needsQuoteRequest(checkout.lines, checkout.shipping)) {
      throw new ShopError("invalid_checkout");
    }
    const serverTime = now();
    const seen = new Set<string>();
    let total = 0;
    for (const line of checkout.lines) {
      if (!line.productId || seen.has(line.productId) || !currentProduct(line.productId)) throw new ShopError("invalid_checkout");
      const reservation = holds.get(line.productId);
      if (!reservation || reservation.cart !== cart || reservation.expires <= serverTime || reservation.ordered) {
        throw new ShopError("product_unavailable");
      }
      seen.add(line.productId);
      total += line.gross ?? 0;
    }
    return { total, deposit: Math.round(total / 5), fingerprint: quoteFingerprint(checkout) };
  }

  return {
    async hold(cart, product) {
      if (!currentProduct(product)) throw new ShopError("product_unavailable");
      const serverTime = now();
      const hold = holds.get(product);
      if (hold && hold.expires > serverTime && (hold.cart !== cart || hold.ordered)) throw new ShopError("product_unavailable");
      const holdUntil = hold && hold.expires > serverTime ? hold.expires : serverTime + CART_HOLD_MS;
      holds.set(product, { cart, expires: holdUntil, ordered: false });
      return { holdUntil, serverTime };
    },

    async release(cart, product) { release(cart, product); },

    async quote(cart, checkout) { return quote(cart, checkout); },

    async place(cart, checkout, expected, attemptKey) {
      const payload = JSON.stringify([checkout, expected]);
      const previous = orders.get(attemptKey);
      if (previous) {
        if (previous.cart !== cart || previous.payload !== payload) throw new ShopError("checkout_key_conflict");
        return previous.receipt;
      }
      if (!checkout.acceptTerms || validateCustomer(checkout.customer, checkout.shipping).length) throw new ShopError("invalid_checkout");
      const current: Quote = quote(cart, checkout);
      if (current.fingerprint !== expected.fingerprint || current.total !== expected.total || current.deposit !== expected.deposit) {
        throw new ShopError("price_changed");
      }
      const holdUntil = now() + PAYMENT_HOLD_MS;
      const receipt = { reference: "TEST-" + (orders.size + 1).toString().padStart(4, "0"), holdUntil };
      for (const line of checkout.lines) {
        if (line.productId) holds.set(line.productId, { cart, expires: holdUntil, ordered: true });
      }
      orders.set(attemptKey, { cart, payload, receipt });
      return receipt;
    },

    async recover(cart, attemptKey) {
      const order = orders.get(attemptKey);
      return order?.cart === cart ? order.receipt : null;
    },

    async request(cart, checkout) {
      if (!checkout.lines.length || !checkout.acceptTerms || validateCustomer(checkout.customer, checkout.shipping).length) {
        throw new ShopError("invalid_checkout");
      }
      for (const line of checkout.lines) {
        if (line.productId) release(cart, line.productId);
      }
    },
  };
}

let demo: ShopApi | undefined;
export function getDemoApi() {
  // Created on the first checkout interaction. No request or customer data leaves the page.
  return (demo ??= createDemoApi());
}
