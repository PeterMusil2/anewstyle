import { useEffect, useRef, useState, type SubmitEvent } from "react";
import { Button } from "@anew/ui/button";
import { Checkbox, Radio, RadioGroup, TextField } from "@anew/ui/fields";
import { displayPrice } from "@anew/pricing/money";
import type { Language, ShopCopy } from "../i18n";
import { publicShopOrigin } from "../lib/catalogue";
import { hasExpiredHold, needsQuoteRequest, type CartLine, type Shipping } from "../lib/cart";
import { attemptFor, quoteFingerprint, ShopError, validateCustomer, type Customer, type Quote, type ShopApi } from "../lib/shop-api";

const initialCustomer: Customer = {
  name: "", email: "", phone: "", company: "",
  address: { street: "", city: "", zip: "" },
};

interface Props {
  label: ShopCopy;
  language: Language;
  cartId: string;
  lines: CartLine[];
  loadApi: () => Promise<ShopApi>;
  localWorker: boolean;
  onComplete: (confirmation: string) => void;
}

export default function Checkout({ label, language, cartId, lines, loadApi, localWorker, onComplete }: Props) {
  const [step, setStep] = useState(0);
  const [shipping, setShipping] = useState<Shipping>("pickup");
  const [customer, setCustomer] = useState(initialCustomer);
  const [discountCode, setDiscountCode] = useState("");
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [errors, setErrors] = useState<ReturnType<typeof validateCustomer>>([]);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [now, setNow] = useState(Date.now);
  const inFlight = useRef(false);
  const title = useRef<HTMLHeadingElement>(null);
  const errorSummary = useRef<HTMLDivElement>(null);
  const inquiry = needsQuoteRequest(lines, shipping, localWorker);
  const expired = hasExpiredHold(lines, now);
  const checkout = { lines, shipping, customer, discountCode, acceptTerms };
  const fingerprint = quoteFingerprint(checkout);
  const currentQuote = quote?.fingerprint === fingerprint ? quote : null;
  const request = inquiry || Boolean(currentQuote?.requestOnly);
  const attemptStorage = "anewstyle:checkout:" + cartId;
  const headings = [label.delivery, label.contact, label.review];

  useEffect(() => {
    const expiries = lines.flatMap((line) => line.holdUntil && line.holdUntil > Date.now() ? [line.holdUntil] : []);
    if (!expiries.length) return;
    const timers = expiries.map((expiry) => window.setTimeout(() => setNow(Date.now()), Math.max(0, expiry - Date.now())));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [lines]);

  function changeStep(next: number) {
    setStep(next);
    setNotice("");
    requestAnimationFrame(() => title.current?.focus({ preventScroll: true }));
  }

  function changeContact(key: "name" | "email" | "phone" | "company", value: string) {
    setCustomer((previous) => ({ ...previous, [key]: value }));
    if (key !== "company") setErrors((previous) => previous.filter((field) => field !== key));
  }

  function changeAddress(key: "street" | "city" | "zip", value: string) {
    setCustomer((previous) => ({ ...previous, address: { ...previous.address, [key]: value } }));
    setErrors((previous) => previous.filter((field) => field !== key));
  }

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    if (step === 0) { changeStep(1); return; }
    if (step === 1) {
      const wrong = validateCustomer(customer, shipping);
      if (wrong.length) {
        setErrors(wrong);
        requestAnimationFrame(() => errorSummary.current?.focus());
        return;
      }
    }
    if (step === 2 && !acceptTerms) return;

    inFlight.current = true;
    setBusy(true);
    setNotice("");
    try {
      if (step === 1) {
        setQuote(!localWorker && inquiry ? null : await (await loadApi()).quote(cartId, checkout));
        changeStep(2);
        return;
      }
      const api = await loadApi();
      if (request) {
        await api.request(cartId, checkout);
        onComplete(label.requested);
        return;
      }

      const raw = sessionStorage.getItem(attemptStorage);
      if (raw) {
        const { key } = JSON.parse(raw) as { key: string };
        const recovered = await api.recover(cartId, key);
        if (recovered) {
          sessionStorage.removeItem(attemptStorage);
          onComplete(label.confirmed + " " + recovered.reference);
          return;
        }
      }
      if (!currentQuote) {
        setQuote(await api.quote(cartId, checkout));
        setNotice(label.priceChanged);
        return;
      }

      const key = await attemptFor(sessionStorage, attemptStorage, checkout, currentQuote);
      const receipt = await api.place(cartId, checkout, currentQuote, key);
      sessionStorage.removeItem(attemptStorage);
      onComplete(label.confirmed + " " + receipt.reference);
    } catch (error) {
      if (error instanceof ShopError && error.code === "product_unavailable") {
        setNotice(label.unavailable);
      } else if (error instanceof ShopError && error.code === "price_changed") {
        sessionStorage.removeItem(attemptStorage);
        setQuote(null);
        setNotice(label.priceChanged);
      } else {
        setNotice(label.tryAgain);
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <form className="checkout" onSubmit={submit} noValidate aria-labelledby="checkout-title">
      <h3 id="checkout-title" ref={title} tabIndex={-1}>{label.checkout} · {headings[step]}</h3>
      <ol className="checkout-progress" aria-label={label.steps}>
        {headings.map((item, index) => <li key={item} aria-current={index === step ? "step" : undefined}>{index + 1}. {item}</li>)}
      </ol>
      {step === 0 ? (
        <RadioGroup label={label.delivery} value={shipping} onChange={(value) => setShipping(value === "toptrans" ? "toptrans" : "pickup")}>
          <Radio value="pickup">{label.pickup}</Radio>
          <Radio value="toptrans">{label.carrier}</Radio>
        </RadioGroup>
      ) : null}
      {step === 1 ? <div className="checkout-fields">
        {errors.length ? (
          <div className="checkout-errors" ref={errorSummary} tabIndex={-1} role="alert">
            <p>{label.correctErrors}</p>
            <ul>{errors.map((field) => <li key={field}><a href={"#checkout-" + field}>{label[field === "street" ? "address" : field]}</a></li>)}</ul>
          </div>
        ) : null}
        <TextField id="checkout-name" label={label.name} autoComplete="name" isRequired isInvalid={errors.includes("name")}
          value={customer.name} onChange={(value) => changeContact("name", value)} />
        <TextField id="checkout-email" label={label.email} type="email" autoComplete="email" isRequired isInvalid={errors.includes("email")}
          value={customer.email} onChange={(value) => changeContact("email", value)} />
        <TextField id="checkout-phone" label={label.phone} type="tel" autoComplete="tel" isRequired isInvalid={errors.includes("phone")}
          value={customer.phone} onChange={(value) => changeContact("phone", value)} />
        <TextField label={label.company} autoComplete="organization" value={customer.company} onChange={(value) => changeContact("company", value)} />
        {shipping === "toptrans" ? <>
          <TextField id="checkout-street" label={label.address} autoComplete="address-line1" isRequired isInvalid={errors.includes("street")}
            value={customer.address.street} onChange={(value) => changeAddress("street", value)} />
          <TextField id="checkout-city" label={label.city} autoComplete="address-level2" isRequired isInvalid={errors.includes("city")}
            value={customer.address.city} onChange={(value) => changeAddress("city", value)} />
          <TextField id="checkout-zip" label={label.zip} autoComplete="postal-code" isRequired isInvalid={errors.includes("zip")}
            value={customer.address.zip} onChange={(value) => changeAddress("zip", value)} />
        </> : null}
        <TextField label={label.discount} value={discountCode} onChange={setDiscountCode} />
      </div> : null}
      {step === 2 ? <>
        <p>{shipping === "pickup" ? label.pickup : label.carrier}</p>
        <p>{customer.email}</p>
        {currentQuote ? <dl className="summary">
          <div><dt>{label.total}</dt><dd>{displayPrice(currentQuote.total, language)}</dd></div>
          {!request ? <div><dt>{label.deposit}</dt><dd>{displayPrice(currentQuote.deposit, language)}</dd></div> : null}
        </dl> : <p>{request ? label.manualPrice : label.priceChanged}</p>}
        <a href={new URL("obchodni-podminky.html", publicShopOrigin).href}>{label.openTerms}</a>
        <Checkbox isSelected={acceptTerms} onChange={setAcceptTerms}>{label.terms}</Checkbox>
      </> : null}
      {notice || expired ? <p className="checkout-notice" role="status">{notice || label.expires}</p> : null}
      <div className="config-actions">
        {step > 0 ? <Button variant="ghost" size="sm" isDisabled={busy} onPress={() => changeStep(step - 1)}>{label.back}</Button> : null}
        <Button type="submit" isPending={busy} isDisabled={(!request && expired) || (step === 2 && !acceptTerms)}>
          {step < 2 ? label.continue : request ? label.request : label.order}
        </Button>
      </div>
    </form>
  );
}
