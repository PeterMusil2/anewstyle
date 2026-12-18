import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { I18nProvider } from "react-aria-components/I18nProvider";
import { Button } from "@anew/ui/button";
import { ThemeToggle, themeStorageKey } from "@anew/ui/theme-toggle";
import { SURFACE_DEFAULT_FRAME } from "@anew/ar/frame";
import { displayPrice } from "@anew/pricing/money";
import { panelLengthMm, panelWidthMm, sizes, versions, type Version } from "@anew/pricing/shop";
import { translations, type Language } from "../i18n";
import { catalogue, initialSelection, matchesSelection, panelSku, readSelection, selectionQuery, type Mode, type Panel, type Selection } from "../lib/catalogue";
import { createCartLine, estimatePanel, replaceCartLine, standaloneKit, type CartLine } from "../lib/cart";
import { ShopError, type ShopApi } from "../lib/shop-api";
import { PatternPicker } from "./PatternPicker";

const Checkout = lazy(() => import("./Checkout"));
const Dimensions = lazy(() => import("./ConfigurationFields").then(({ Dimensions }) => ({ default: Dimensions })));
const PanelSet = lazy(() => import("./ConfigurationFields").then(({ PanelSet }) => ({ default: PanelSet })));
const Options = lazy(() => import("./ConfigurationFields").then(({ Options }) => ({ default: Options })));
const ModelPreview = lazy(() => import("./ModelPreview"));
const setOptions = [...new Set(catalogue.filter((item) => item.isSet).map(panelSku))];
const modes: Mode[] = ["panel", "set", "custom"];
const loadApi = () => import("../lib/demo-api").then(({ getDemoApi }) => getDemoApi());

const loadLocalApi = () => import("../lib/worker-api").then(({ createLocalWorkerApi }) => createLocalWorkerApi(location.origin));

export default function Shop({ language, localWorker }: { language: Language; localWorker: boolean }) {
  const label = translations[language];
  const headings = [label.size, label.pattern, label.version, label.summary];
  const [selection, setSelection] = useState(initialSelection);
  const [step, setStep] = useState(0);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("dark");
  const [modelOpen, setModelOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [available, setAvailable] = useState<Set<string> | null>(null);
  const basket = useRef("");
  const pending = useRef(false);
  const stepTitle = useRef<HTMLHeadingElement>(null);
  const cartTitle = useRef<HTMLHeadingElement>(null);

  const product = catalogue.find((item) => item.id === selection.pattern);
  const options = catalogue.filter((item) => matchesSelection(item, selection) && (!available || available.has(item.id)));
  const apiLoader: () => Promise<ShopApi> = localWorker ? loadLocalApi : loadApi;
  const canContinue = selection.mode === "panel" || (selection.mode === "set" && Boolean(selection.set)) ||
    (selection.mode === "custom" && [selection.width, selection.height].every((value) => Number.isInteger(value) && value >= 1 && value <= 3000));
  const counts = label.cart + " (" + cart.length + ")";

  useEffect(() => {
    const initial = readSelection(new URLSearchParams(location.search));
    setSelection(initial);
    setStep(initial.version ? 3 : initial.pattern ? 2 : 0);
    setTheme(document.documentElement.dataset.theme === "light" ? "light" : "dark");
    const showCart = () => {
      if (location.hash === "#kosik") setCartOpen(true);
    };
    showCart();
    window.addEventListener("hashchange", showCart);
    return () => window.removeEventListener("hashchange", showCart);
  }, []);

  useEffect(() => {
    if (!localWorker) return;
    if (!basket.current) basket.current = crypto.randomUUID().replaceAll("-", "");
    let cancelled = false;
    let generation = 0;
    async function refresh() {
      const current = ++generation;
      try {
        const api = await loadLocalApi();
        const response = await api.readCatalogue(basket.current);
        if (cancelled || current !== generation) return;
        setAvailable(new Set(response.products.filter((item) =>
          item.inventoryStatus === "available" || item.id in response.cartHolds,
        ).map((item) => item.id)));
      } catch {
        if (!cancelled) setMessage(label.tryAgain);
      }
    }
    function onVisibilityChange() {
      if (!document.hidden) void refresh();
    }
    void refresh();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [localWorker, label.tryAgain]);

  function chooseStep(next: number, draft: Selection = selection, panel = product) {
    setSelection(draft);
    setStep(next);
    setModelOpen(false);
    const hash = document.getElementById("pruvodce");
    const query = selectionQuery(draft, panel);
    history.replaceState(null, "", "?" + query + "#krok-" + (next + 1));
    requestAnimationFrame(() => {
      stepTitle.current?.focus({ preventScroll: true });
      hash?.scrollIntoView({ block: "start" });
    });
  }

  function cartId() {
    if (!basket.current) basket.current = crypto.randomUUID().replaceAll("-", "");
    return basket.current;
  }

  function openCart() {
    setCartOpen(true);
    location.hash = "kosik";
    requestAnimationFrame(() => cartTitle.current?.focus());
  }

  async function addLine(line: CartLine) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setMessage("");
    try {
      const hold = line.productId ? await (await apiLoader()).hold(cartId(), line.productId) : undefined;
      setCart((items) => replaceCartLine(items, { ...line, holdUntil: hold?.holdUntil }));
      setMessage(label.added);
      openCart();
    } catch (error) {
      setMessage(error instanceof ShopError && error.code === "product_unavailable" ? label.unavailable : label.tryAgain);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  async function removeLine(line: CartLine) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      if (line.productId) await (await apiLoader()).release(cartId(), line.productId);
      setCart((items) => items.filter((item) => item.key !== line.key));
    } catch {
      setMessage(label.tryAgain);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  function chooseMode(mode: Mode) {
    setSelection((current) => ({ ...current, mode, pattern: null, version: null }));
  }

  function resize(axis: "width" | "height", value: number) {
    setSelection((current) => {
      const next = { ...current, [axis]: value, pattern: null, version: null };
      const shorter = Math.min(next.width, next.height);
      return { ...next, size: sizes.find((size) => panelWidthMm[size] >= shorter) ?? "xxxl" };
    });
  }

  function selectProduct(panel: Panel) {
    chooseStep(2, { ...selection, pattern: panel.id, version: null }, panel);
  }

  function chooseVersion(version: Version) {
    chooseStep(3, { ...selection, version, frame: SURFACE_DEFAULT_FRAME, mounting: false });
  }

  function changeTheme(value: "light" | "dark") {
    document.documentElement.dataset.theme = value;
    try { localStorage.setItem(themeStorageKey, value); } catch {}
    setTheme(value);
  }

  return (
    <I18nProvider locale={language === "cs" ? "cs-CZ" : "en-GB"}>
      <div className="config-grid">
        <section className="config-main" aria-labelledby="config-title">
          <div className="config-toolbar">
            <h2 id="config-title">{label.configure}</h2>
            <ThemeToggle label={label.lightTheme} theme={theme} onChange={changeTheme} />
          </div>
          <nav aria-label={label.steps} className="config-steps">
            <ol>
              {headings.map((title, index) => (
                <li key={title}>
                  <Button size="sm" variant={step === index ? "primary" : "ghost"} aria-current={step === index ? "step" : undefined}
                    isDisabled={(index > 0 && !canContinue) || (index > 1 && !product) || (index > 2 && !selection.version)}
                    onPress={() => chooseStep(index)}>
                    {index + 1}. {title}
                  </Button>
                </li>
              ))}
            </ol>
          </nav>
          <h3 ref={stepTitle} tabIndex={-1}>{headings[step]}</h3>
          {step === 0 ? <>
            <div className="config-choices" role="group" aria-label={label.size}>
              {modes.map((mode) => (
                <Button key={mode} variant={mode === selection.mode ? "primary" : "outline"} aria-pressed={mode === selection.mode} onPress={() => chooseMode(mode)}>
                  {label[mode]}
                </Button>
              ))}
            </div>
            {selection.mode === "panel" ? (
              <div className="size-grid" role="group" aria-label={label.chooseSize}>
                {sizes.map((size) => (
                  <button type="button" className="option-card" key={size} aria-pressed={size === selection.size}
                    onClick={() => setSelection((current) => ({ ...current, size, pattern: null, version: null }))}>
                    <strong>{size.toUpperCase()}</strong><span>{panelLengthMm} × {panelWidthMm[size]} mm</span>
                  </button>
                ))}
              </div>
            ) : selection.mode === "set" ? (
              <Suspense fallback={<p role="status">{label.pending}</p>}>
                <PanelSet label={label} options={setOptions} value={selection.set}
                  onChange={(set) => setSelection((current) => ({ ...current, set, pattern: null, version: null }))} />
              </Suspense>
            ) : (
              <Suspense fallback={<p role="status">{label.pending}</p>}><Dimensions label={label} selection={selection} resize={resize} /></Suspense>
            )}
            <Button className="config-next" isDisabled={!canContinue} onPress={() => chooseStep(1)}>{label.continue}</Button>
          </> : null}
          {step === 1 ? <PatternPicker key={[selection.mode, selection.size, selection.set].join(":")} options={options} label={label} onSelect={selectProduct} /> : null}
          {step === 2 && product ? (
            <div className="version-grid">
              {versions.map((version) => {
                const price = estimatePanel(selection, product, version);
                return <button type="button" className="option-card" key={version} onClick={() => chooseVersion(version)}>
                  <strong>{version}</strong>
                  <span>{label[version === "SLIM" ? "slim" : version === "BASIC" ? "basic" : "deluxe"]}</span>
                  <span>{price === null ? label.manualPrice : displayPrice(price, language) + " " + label.includingVat}</span>
                </button>;
              })}
            </div>
          ) : null}
          {step === 3 && product && selection.version ? (() => {
            const line = createCartLine(selection, product, selection.version);
            return <>
              <dl className="summary">
                <div><dt>{label.pattern}</dt><dd>{product.pattern.toUpperCase()}</dd></div>
                <div><dt>{label.size}</dt><dd>{line.dimensions}</dd></div>
                <div><dt>{label.version}</dt><dd>{line.version}</dd></div>
                <div><dt>{label.total}</dt><dd>{line.gross === null ? label.manualPrice : displayPrice(line.gross, language)}</dd></div>
              </dl>
              {product.canReverse || selection.version !== "BASIC" ? (
                <Suspense fallback={<p role="status">{label.pending}</p>}>
                  <Options label={label} selection={selection} canReverse={product.canReverse}
                    update={(value) => setSelection((current) => ({ ...current, ...value }))} />
                </Suspense>
              ) : null}
              <div className="config-actions">
                {localWorker && line.custom ? (
                  <a className="shop-cta" href={"mailto:info@anewstyle.cz?subject=" + encodeURIComponent(label.custom) +
                    "&body=" + encodeURIComponent([line.dimensions, product.pattern, selection.version].join(" · "))}>{label.requestCustom}</a>
                ) : <Button size="lg" isPending={busy} onPress={() => addLine(line)}>{label.add}</Button>}
                <Button variant="outline" aria-expanded={modelOpen} onPress={() => setModelOpen((open) => !open)}>{label.preview3d}</Button>
              </div>
              {modelOpen ? <Suspense fallback={<p role="status">{label.pending}</p>}><ModelPreview label={label.preview3dAlt} /></Suspense> : null}
            </>;
          })() : null}
          {step > 0 ? <Button variant="ghost" className="config-back" onPress={() => chooseStep(step - 1)}>{label.back}</Button> : null}
          <p role="status" aria-live="polite">{message}</p>
        </section>
        <aside className="cart-panel" id="kosik" aria-labelledby="cart-title">
          <h2 id="cart-title" tabIndex={-1} ref={cartTitle}>{counts}</h2>
          {cart.length ? <ul className="cart-lines">
            {cart.map((line) => <li key={line.key}>
              <div>
                <strong>{line.kind === "kit" ? label.standaloneKit : [label.pattern, line.pattern.toUpperCase(), line.version].join(" ")}</strong>
                <p>{line.dimensions}</p>
                <span>{line.gross === null ? label.priceOnRequest : displayPrice(line.gross, language)}</span>
              </div>
              <Button variant="ghost" size="sm" isDisabled={busy} aria-label={label.remove + " " + (line.pattern || label.standaloneKit)} onPress={() => removeLine(line)}>{label.remove}</Button>
            </li>)}
          </ul> : <p>{label.emptyCart}</p>}
          {cart.length && !cartOpen ? <Button onPress={openCart}>{label.goCart}</Button> : null}
          {cart.length && cartOpen ? (
            <Suspense fallback={<p role="status">{label.pending}</p>}>
              <Checkout label={label} language={language} cartId={cartId()} lines={cart} loadApi={apiLoader} localWorker={localWorker} onComplete={(confirmation) => { setCart([]); setMessage(confirmation); }} />
            </Suspense>
          ) : null}
          {!cart.some((line) => line.kind === "kit") ? (
            <Button variant="outline" size="sm" className="kit-button" isPending={busy} onPress={() => addLine({ ...standaloneKit, key: "slim-kit-" + selection.size, kitSize: selection.size })}>{label.standaloneKit}</Button>
          ) : null}
        </aside>
      </div>
    </I18nProvider>
  );
}
