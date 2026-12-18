import type { CartLine, Shipping } from "./cart";

export interface Address { street: string; city: string; zip: string }
export interface Customer {
  name: string;
  email: string;
  phone: string;
  company: string;
  address: Address;
}

export interface Checkout {
  lines: readonly CartLine[];
  shipping: Shipping;
  customer: Customer;
  discountCode: string;
  acceptTerms: boolean;
}

export interface Quote {
  total: number;
  deposit: number;
  fingerprint: string;
  requestOnly?: boolean;
  returnFreightMax?: number;
}

export interface Receipt { reference: string; holdUntil: number; statusToken?: string }
export interface Reservation { holdUntil: number; serverTime: number }

export type ShopErrorCode = "product_unavailable" | "price_changed" | "checkout_key_conflict" | "invalid_checkout";

export class ShopError extends Error {
  constructor(public readonly code: ShopErrorCode) { super(code); }
}

export interface ShopApi {
  hold(cart: string, product: string): Promise<Reservation>;
  release(cart: string, product: string): Promise<void>;
  quote(cart: string, checkout: Checkout): Promise<Quote>;
  place(cart: string, checkout: Checkout, quote: Quote, attemptKey: string): Promise<Receipt>;
  recover(cart: string, attemptKey: string): Promise<Receipt | null>;
  request(cart: string, checkout: Checkout): Promise<void>;
}

export function quoteFingerprint({ lines, shipping, customer, discountCode }: Checkout) {
  return JSON.stringify([lines, shipping, customer.email.trim().toLowerCase(), discountCode.trim()]);
}

export function validateCustomer(customer: Customer, shipping: Shipping) {
  const valid = {
    name: Boolean(customer.name.trim()),
    email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email.trim()),
    phone: customer.phone.replace(/\D/g, "").length >= 7,
    street: shipping === "pickup" || Boolean(customer.address.street.trim()),
    city: shipping === "pickup" || Boolean(customer.address.city.trim()),
    zip: shipping === "pickup" || /^\d{3}\s?\d{2}$/.test(customer.address.zip.trim()),
  };
  return Object.entries(valid).filter(([, ok]) => !ok).map(([field]) => field as keyof typeof valid);
}

type Attempt = { key: string; hash: string };

export class PendingCheckout extends Error {}

export async function attemptFor(
  storage: Pick<Storage, "getItem" | "setItem">,
  key: string,
  checkout: Checkout,
  quote: Quote,
) {
  const hashBuffer = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([checkout, quote])));
  const hash = Array.from(new Uint8Array(hashBuffer), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const raw = storage.getItem(key);
  if (raw) {
    const attempt = JSON.parse(raw) as Attempt;
    if (attempt.hash !== hash) throw new PendingCheckout("Recover the previous checkout first");
    return attempt.key;
  }
  const attempt = { key: crypto.randomUUID(), hash };
  storage.setItem(key, JSON.stringify(attempt));
  return attempt.key;
}
