export const VAT_PERCENT = 21;

export function includeVat(netHalere: number) {
  if (!Number.isSafeInteger(netHalere) || netHalere < 0 || netHalere > Math.floor(Number.MAX_SAFE_INTEGER / 121)) {
    throw new RangeError("Invalid net price in haléře");
  }
  return Math.round(netHalere * (100 + VAT_PERCENT) / 100);
}

export function displayPrice(halere: number, locale: "cs" | "en") {
  return new Intl.NumberFormat(locale === "cs" ? "cs-CZ" : "en-GB", {
    style: "currency",
    currency: "CZK",
    maximumFractionDigits: halere % 100 ? 2 : 0,
    minimumFractionDigits: halere % 100 ? 2 : 0,
  }).format(halere / 100);
}
