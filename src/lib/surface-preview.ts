import type { ModelViewerElement } from "@google/model-viewer";
import {
  detectSamsungArDevice,
  isAndroidArDevice,
  isAppleQuickLookDevice,
  isSamsungArFallback,
  isSamsungInternet,
  launchPanelQuickLook,
  panelArPlacementForDevice,
  safariArUrl,
  samsungInternetArIntent,
  shouldOpenArInSafari,
  shouldOpenArInSamsungInternet,
  waitForArAvailability,
  type ArBrowserIdentity,
} from "./panel-ar";
import {
  surfaceFrame, surfaceFrameColor, surfaceModelPath, surfaceWebModelPath, surfaceWebTexturePath,
  SURFACE_DEFAULT_FRAME, SURFACE_DEFAULT_ORIENTATION, SURFACE_DEFAULT_STATE, SURFACE_STATES,
} from "./surface-ar";

function hasDecorTexture(viewer: ModelViewerElement) {
  return Boolean(viewer.model?.getMaterialByName("Decor")?.pbrMetallicRoughness.baseColorTexture?.texture);
}

function waitForSurface(viewer: ModelViewerElement, path: string, signal: AbortSignal) {
  if (signal.aborted) return Promise.reject(signal.reason);
  if (viewer.src === path && viewer.loaded) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const expectedUrl = new URL(path, location.href).href;
    const cleanup = () => {
      window.clearTimeout(timer);
      viewer.removeEventListener("load", onLoad);
      viewer.removeEventListener("error", onError);
      signal.removeEventListener("abort", onAbort);
    };
    const fail = (error: unknown) => {
      cleanup();
      reject(error);
    };
    const onLoad = (event: Event) => {
      const url = (event as CustomEvent<{ url: string }>).detail?.url;
      if (url && new URL(url, location.href).href !== expectedUrl) return;
      cleanup();
      resolve();
    };
    const onError = () => fail(new Error(`Could not load ${path}`));
    const onAbort = () => fail(signal.reason);
    const timer = window.setTimeout(() => fail(new DOMException(`Timed out loading ${path}`, "TimeoutError")), 20000);
    viewer.addEventListener("load", onLoad);
    viewer.addEventListener("error", onError);
    signal.addEventListener("abort", onAbort, { once: true });
    viewer.src = path;
  });
}

export function initSurfacePreview() {
  const dialog = document.querySelector<HTMLDialogElement>("#surface-preview");
  if (!dialog || dialog.hasAttribute("data-ready")) return;
  const viewer = dialog.querySelector<ModelViewerElement>("model-viewer");
  const poster = dialog.querySelector<HTMLElement>("[data-surface-poster]");
  const posterImage = dialog.querySelector<HTMLImageElement>("[data-surface-poster-image]");
  const title = dialog.querySelector<HTMLElement>("#surface-preview-title");
  const sizes = dialog.querySelector<HTMLFieldSetElement>("[data-surface-sizes]");
  const state = dialog.querySelector<HTMLSelectElement>("[data-surface-state]");
  const orientation = dialog.querySelector<HTMLSelectElement>("[data-surface-orientation]");
  const orientationField = dialog.querySelector<HTMLElement>("[data-surface-orientation-field]");
  const frame = dialog.querySelector<HTMLSelectElement>("[data-surface-frame]");
  const actions = dialog.querySelector<HTMLElement>("[data-surface-actions]");
  const launch = dialog.querySelector<HTMLButtonElement>("[data-surface-launch]");
  const status = dialog.querySelector<HTMLElement>("[data-surface-status]");
  if (!viewer || !poster || !posterImage || !title || !sizes || !state || !orientation || !orientationField || !frame || !actions || !launch || !status) return;
  dialog.dataset.ready = "";

  const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-surface-pattern]"));
  const browser = navigator as Navigator & ArBrowserIdentity;
  const { userAgent, maxTouchPoints, userAgentData } = browser;
  const isAndroid = isAndroidArDevice(userAgent, userAgentData?.platform);
  const quickLook = isAppleQuickLookDevice(userAgent, maxTouchPoints);
  const safari = shouldOpenArInSafari(userAgent, location.search);
  const samsungUnavailable = isSamsungArFallback(location.search) && !isSamsungInternet(userAgent, userAgentData?.brands);
  let samsungDevice: boolean | undefined;
  const samsungDetection = isAndroid ? detectSamsungArDevice(browser) : Promise.resolve(false);
  const openInSamsungInternet = () =>
    shouldOpenArInSamsungInternet(userAgent, location.search, samsungDevice, userAgentData?.brands, userAgentData?.platform);
  const mobileAr = isAndroid || quickLook;
  orientationField.hidden = quickLook;
  actions.hidden = !mobileAr || samsungUnavailable;

  let selected: HTMLButtonElement | undefined;
  let pending: AbortController | undefined;
  let startingAr = false;
  const loadedTextures = new Set<string>();
  const selectedSize = () => sizes.querySelector<HTMLInputElement>("input:checked")?.value;
  const showStatus = (kind?: "loading" | "error" | "unavailable" | "samsungUnavailable") => {
    status.textContent = kind ? status.dataset[kind] ?? "" : "";
  };

  const prepare = async () => {
    const button = selected;
    const pattern = button?.dataset.surfacePattern;
    const size = selectedSize();
    if (!button || !pattern || !size) return;
    pending?.abort();
    const request = new AbortController();
    pending = request;
    const { signal } = request;
    const lighting = SURFACE_STATES.find((choice) => choice === state.value) ?? SURFACE_DEFAULT_STATE;
    const finish = surfaceFrame(frame.value);
    const landscape = orientation.value === "90" && !quickLook;
    // Phones that opened the earlier preview may still have the weaker HALO cached.
    const revision = lighting === "deluxe" ? "?v=shop-halo-1" : "";
    const legacyPath = surfaceModelPath(pattern, size, lighting, "glb", landscape) + revision;
    const path = surfaceWebModelPath(pattern, size, lighting, landscape);
    const texture = surfaceWebTexturePath(pattern, lighting);
    const alreadyLoaded = viewer.loaded && (viewer.src === path || viewer.src === legacyPath) && hasDecorTexture(viewer);
    launch.disabled = true;

    if (!alreadyLoaded) {
      delete viewer.dataset.loaded;
      const cardImage = button.querySelector("img");
      const photo = cardImage?.currentSrc || cardImage?.getAttribute("src");
      if (photo) posterImage.src = photo;
      const stone = pattern.startsWith("stone-");
      poster.toggleAttribute("data-rotated", stone !== landscape);
      poster.toggleAttribute("data-low-light", lighting === "off");
      poster.dataset.split = sizes.querySelector("input[data-stacked]:checked")
        ? (landscape ? "vertical" : "horizontal") : "";
      poster.hidden = !photo;
      showStatus("loading");
    }

    const hints: HTMLLinkElement[] = [];
    const preload = (href: string) => {
      const link = document.createElement("link");
      link.rel = "preload";
      link.as = "fetch";
      link.crossOrigin = "anonymous";
      link.href = href;
      hints.push(link);
      document.head.append(link);
    };
    const clearHints = () => {
      for (const link of hints) link.remove();
    };
    signal.addEventListener("abort", clearHints, { once: true });

    try {
      if (!alreadyLoaded) {
        // Start the first model alongside the library and fetch new textures
        // alongside their geometry. The loader consumes the same URLs.
        if (!customElements.get("model-viewer")) preload(path);
        if (!loadedTextures.has(texture)) preload(texture);
      }
      await import("@google/model-viewer");
      await customElements.whenDefined("model-viewer");
      if (signal.aborted || !dialog.open) return;

      viewer.setAttribute("ar-placement", panelArPlacementForDevice(userAgent, maxTouchPoints));
      viewer.toggleAttribute("data-ar-dim-camera", isAndroid && lighting !== "off");
      viewer.toggleAttribute("data-ar-baked-halo", isAndroid && lighting === "deluxe");
      if (quickLook) viewer.iosSrc = surfaceModelPath(pattern, size, lighting, "usdz", false, finish) + revision;
      if (!alreadyLoaded) {
        try {
          await waitForSurface(viewer, path, signal);
          if (signal.aborted) return;
          // A glTF can finish loading even when an external image failed.
          if (!hasDecorTexture(viewer)) throw new Error("Missing shared decor texture");
          loadedTextures.add(texture);
        } catch (error) {
          if (signal.aborted || (error instanceof DOMException && error.name === "TimeoutError")) throw error;
          await waitForSurface(viewer, legacyPath, signal);
        }
      }
      if (signal.aborted || !dialog.open) return;

      if (!hasDecorTexture(viewer)) throw new Error("Missing decor texture");
      const frameMaterial = viewer.model?.getMaterialByName("Frame");
      if (!frameMaterial) throw new Error("Missing frame material");
      frameMaterial.pbrMetallicRoughness.setBaseColorFactor(surfaceFrameColor(finish));
      viewer.dataset.frameRal = finish;
      poster.hidden = true;
      viewer.dataset.loaded = "";
      showStatus();
      if (!mobileAr) return;
      if (samsungUnavailable) {
        showStatus("samsungUnavailable");
        return;
      }
      samsungDevice = await samsungDetection;
      if (signal.aborted || !dialog.open) return;
      const available = quickLook || openInSamsungInternet() || await waitForArAvailability(() => signal.aborted || viewer.canActivateAR);
      if (signal.aborted || !dialog.open) return;
      launch.disabled = !available;
      if (!available) showStatus("unavailable");
    } catch (error) {
      if (signal.aborted) return;
      console.error("Could not prepare the surface preview:", error);
      showStatus("error");
    } finally {
      signal.removeEventListener("abort", clearHints);
      clearHints();
    }
  };

  const open = (button: HTMLButtonElement) => {
    selected = button;
    title.textContent = button.dataset.patternTitle ?? "";
    viewer.setAttribute("alt", title.textContent);
    if (!dialog.open) dialog.showModal();
    dialog.querySelector(".surface-preview__body")?.scrollTo(0, 0);
    void prepare();
  };

  buttons.forEach((button) => button.addEventListener("click", () => {
    state.value = SURFACE_DEFAULT_STATE;
    orientation.value = SURFACE_DEFAULT_ORIENTATION;
    frame.value = SURFACE_DEFAULT_FRAME;
    open(button);
  }));
  [sizes, state, orientation, frame].forEach((control) => control.addEventListener("change", () => void prepare()));

  launch.addEventListener("click", () => {
    const pattern = selected?.dataset.surfacePattern;
    const size = selectedSize();
    if (!pattern || !size || startingAr) return;
    const samsung = openInSamsungInternet();
    if (safari || samsung) {
      const destination = new URL(location.href);
      destination.searchParams.set("ar-pattern", pattern);
      destination.searchParams.set("ar-size", size);
      destination.searchParams.set("ar-state", state.value);
      destination.searchParams.set("ar-orientation", orientation.value);
      destination.searchParams.set("ar-ral", surfaceFrame(frame.value));
      location.href = safari ? safariArUrl(destination.href) : samsungInternetArIntent(destination.href);
      return;
    }
    if (quickLook && viewer.iosSrc) {
      launchPanelQuickLook(viewer.iosSrc);
      return;
    }
    if (viewer.canActivateAR) {
      // Native launch must begin in the original click to retain user activation.
      startingAr = true;
      launch.disabled = true;
      const loadedRequest = pending;
      void viewer.activateAR()
        .catch(() => { if (dialog.open && loadedRequest === pending) showStatus("unavailable"); })
        .finally(() => {
          startingAr = false;
          if (dialog.open && loadedRequest === pending) launch.disabled = !viewer.canActivateAR;
        });
    }
  });

  viewer.addEventListener("ar-status", (event) => {
    if ((event as CustomEvent<{ status: string }>).detail.status === "failed") showStatus("unavailable");
  });
  dialog.addEventListener("close", () => {
    pending?.abort();
    selected?.focus();
  });
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });

  const query = new URLSearchParams(location.search);
  const requested = buttons.find((button) => button.dataset.surfacePattern === query.get("ar-pattern"));
  if (requested) {
    const requestedSize = Array.from(sizes.querySelectorAll<HTMLInputElement>("input"))
      .find((input) => input.value === query.get("ar-size"));
    if (requestedSize) requestedSize.checked = true;
    for (const [control, key] of [[state, "ar-state"], [orientation, "ar-orientation"]] as const) {
      const value = query.get(key);
      if (value && Array.from(control.options).some((entry) => entry.value === value)) control.value = value;
    }
    frame.value = surfaceFrame(query.get("ar-ral"));
    open(requested);
  }
}
