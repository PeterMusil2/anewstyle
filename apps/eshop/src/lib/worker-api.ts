import type { CartLine } from "./cart";
import { quoteFingerprint, ShopError, type Checkout, type Quote, type ShopApi, type ShopErrorCode } from "./shop-api";

interface WorkerQuote {
  requiresManualReview?: boolean;
  returnFreight?: { needsOffer?: boolean; maxGrossHalere?: number };
  totals: { orderGrossHalere: number; depositHalere: number | null };
}
interface WorkerReceipt { orderId: string; holdExpiresAt: number; statusToken: string }
interface Catalogue {
  products: {
    id: string;
    inventoryStatus: string;
    productType: "panel" | "set" | "mounting-kit";
    size: string;
    componentSizes: string[];
    prices: Record<string, number>;
  }[];
  cartHolds: Record<string, number>;
  testMode: boolean;
}

export class WorkerResponseError extends ShopError {
  constructor(public readonly status: number, public readonly apiCode: string) {
    super(apiCode === "product_unavailable" || apiCode === "price_changed" || apiCode === "checkout_key_conflict" ? apiCode : "invalid_checkout");
  }
}

function itemsFor(lines: readonly CartLine[]) {
  return lines.map((line) => ({
    productId: line.kind === "kit" ? "kit-" + (line.kitSize ?? "l") : line.productId,
    version: line.version ?? "SLIM",
    quantity: 1,
    slimMountingKit: line.mounting === true,
    reversed: line.reverse === true,
    ...(line.version === "DELUXE" ? { frameRal: line.frame } : {}),
  }));
}

function quotePayload(checkout: Checkout) {
  return {
    items: itemsFor(checkout.lines),
    shippingMethod: checkout.shipping,
    destination: { countryCode: "CZ" },
    discountCode: checkout.discountCode.trim(),
    customer: { email: checkout.customer.email.trim() },
  };
}

function checkoutPayload(checkout: Checkout) {
  const { name, email, phone, company, address } = checkout.customer;
  return {
    ...quotePayload(checkout),
    customer: { name, email, phone },
    acceptTerms: checkout.acceptTerms,
    branch: checkout.shipping === "pickup" ? "Showroom Hybešova 61, Brno" : "",
    shippingAddress: checkout.shipping === "toptrans" ? {
      line1: address.street, city: address.city, postalCode: address.zip, countryCode: "CZ",
    } : undefined,
    company: { name: company },
  };
}

export function createLocalWorkerApi(base: string, fetcher: typeof fetch = fetch) {
  const origin = new URL(base);
  if (!["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname)) {
    throw new Error("Local Worker checkout requires a loopback origin");
  }

  async function send<T>(cart: string, path: string, init?: RequestInit): Promise<T> {
    const headers = new Headers(init?.headers);
    headers.set("accept", "application/json");
    headers.set("x-cart-token", cart);
    if (init?.body) headers.set("content-type", "application/json");
    const result = await fetcher(new URL(path + "/", origin), { ...init, headers });
    const data = await result.json() as T & { error?: { code?: ShopErrorCode | string } };
    if (!result.ok) throw new WorkerResponseError(result.status, data.error?.code ?? "worker_error");
    return data;
  }

  return {
    async readCatalogue(cart: string) {
      const catalogue = await send<Catalogue>(cart, "/api/catalog");
      if (catalogue.testMode !== true) throw new Error("The Worker must be in test mode");
      return catalogue;
    },

    async hold(cart, product) {
      const { expiresAt, serverTime } = await send<{ expiresAt: number; serverTime: number }>(cart,
        "/api/cart/holds/" + encodeURIComponent(product), { method: "PUT" });
      return { holdUntil: expiresAt * 1000, serverTime: serverTime * 1000 };
    },

    async release(cart, product) {
      await send(cart, "/api/cart/holds/" + encodeURIComponent(product), { method: "DELETE" });
    },

    async quote(cart, checkout) {
      const { totals, requiresManualReview, returnFreight } = await send<WorkerQuote>(cart, "/api/checkout/quote", {
        method: "POST", body: JSON.stringify(quotePayload(checkout)),
      });
      return {
        total: totals.orderGrossHalere,
        deposit: totals.depositHalere ?? 0,
        fingerprint: quoteFingerprint(checkout),
        requestOnly: requiresManualReview || returnFreight?.needsOffer || totals.depositHalere === null,
        returnFreightMax: returnFreight?.maxGrossHalere,
      };
    },

    async place(cart, checkout, quote, attemptKey) {
      const result = await send<WorkerReceipt>(cart, "/api/orders/deposit", {
        method: "POST", headers: { "idempotency-key": attemptKey },
        body: JSON.stringify({
          ...checkoutPayload(checkout),
          expectedOrderGrossHalere: quote.total,
          expectedDepositHalere: quote.deposit,
          expectedReturnFreightMaxGrossHalere: quote.returnFreightMax,
        }),
      });
      return { reference: result.orderId, holdUntil: result.holdExpiresAt * 1000, statusToken: result.statusToken };
    },

    async recover(cart, attemptKey) {
      try {
        const result = await send<WorkerReceipt>(cart, "/api/orders/recover", {
          method: "GET", headers: { "idempotency-key": attemptKey },
        });
        return { reference: result.orderId, holdUntil: result.holdExpiresAt * 1000, statusToken: result.statusToken };
      } catch (error) {
        if (error instanceof WorkerResponseError && error.status === 404 && error.apiCode === "checkout_attempt_not_found") return null;
        throw error;
      }
    },

    async request(cart, checkout) {
      await send(cart, "/api/requests", { method: "POST", body: JSON.stringify(checkoutPayload(checkout)) });
      await Promise.allSettled(checkout.lines.flatMap((line) => line.productId
        ? [send(cart, "/api/cart/holds/" + encodeURIComponent(line.productId), { method: "DELETE" })] : []));
    },
  } satisfies ShopApi & { readCatalogue(cart: string): Promise<Catalogue> };
}
