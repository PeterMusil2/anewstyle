import type { ModelViewerElement } from "@google/model-viewer";
import {
  isAndroidArDevice,
  isAppleQuickLookDevice,
  panelArPlacementForDevice,
  safariArUrl,
  samsungInternetArIntent,
  shouldOpenArInSafari,
  shouldOpenArInSamsungInternet,
  waitForArAvailability,
} from "./panel-ar";
import { surfaceModelPath, SURFACE_DEFAULT_ORIENTATION, SURFACE_DEFAULT_STATE, SURFACE_STATES } from "./surface-ar";

function waitForSurface(viewer: ModelViewerElement, path: string, signal: AbortSignal) {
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
    const timer = window.setTimeout(onError, 20000);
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
  const title = dialog.querySelector<HTMLElement>("#surface-preview-title");
  const sizes = dialog.querySelector<HTMLFieldSetElement>("[data-surface-sizes]");
  const state = dialog.querySelector<HTMLSelectElement>("[data-surface-state]");
  const orientation = dialog.querySelector<HTMLSelectElement>("[data-surface-orientation]");
  const orientationField = dialog.querySelector<HTMLElement>("[data-surface-orientation-field]");
  const actions = dialog.querySelector<HTMLElement>("[data-surface-actions]");
  const launch = dialog.querySelector<HTMLButtonElement>("[data-surface-launch]");
  const status = dialog.querySelector<HTMLElement>("[data-surface-status]");
  if (!viewer || !title || !sizes || !state || !orientation || !orientationField || !actions || !launch || !status) return;
  dialog.dataset.ready = "";

  const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-surface-pattern]"));
  const { userAgent, maxTouchPoints } = navigator;
  const isAndroid = isAndroidArDevice(userAgent);
  const quickLook = isAppleQuickLookDevice(userAgent, maxTouchPoints);
  const safari = shouldOpenArInSafari(userAgent, location.search);
  const samsung = shouldOpenArInSamsungInternet(userAgent, location.search);
  const mobileAr = isAndroid || quickLook;
  orientationField.hidden = quickLook;
  actions.hidden = !mobileAr;

  let selected: HTMLButtonElement | undefined;
  let pending: AbortController | undefined;
  const selectedSize = () => sizes.querySelector<HTMLInputElement>("input:checked")?.value;
  const showStatus = (kind?: "loading" | "error" | "unavailable") => {
    status.textContent = kind ? status.dataset[kind] ?? "" : "";
  };

  const prepare = async () => {
    const pattern = selected?.dataset.surfacePattern;
    const size = selectedSize();
    if (!pattern || !size) return;
    pending?.abort();
    const request = new AbortController();
    pending = request;
    const { signal } = request;
    const lighting = SURFACE_STATES.find((choice) => choice === state.value) ?? SURFACE_DEFAULT_STATE;
    const landscape = orientation.value === "90" && !quickLook;
    const path = surfaceModelPath(pattern, size, lighting, "glb", landscape);
    launch.disabled = true;
    showStatus("loading");

    try {
      await import("@google/model-viewer");
      await customElements.whenDefined("model-viewer");
      if (signal.aborted || !dialog.open) return;

      viewer.setAttribute("ar-placement", panelArPlacementForDevice(userAgent, maxTouchPoints));
      viewer.toggleAttribute("data-ar-dim-camera", isAndroid && lighting !== "off");
      viewer.toggleAttribute("data-ar-baked-halo", isAndroid && lighting === "deluxe");
      if (quickLook) viewer.iosSrc = surfaceModelPath(pattern, size, lighting, "usdz");
      if (!viewer.loaded || viewer.src !== path) delete viewer.dataset.loaded;
      await waitForSurface(viewer, path, signal);
      if (signal.aborted || !dialog.open) return;

      viewer.dataset.loaded = "";
      showStatus();
      if (!mobileAr) return;
      const available = safari || samsung || await waitForArAvailability(() => signal.aborted || viewer.canActivateAR);
      if (signal.aborted || !dialog.open) return;
      launch.disabled = !available;
      if (!available) showStatus("unavailable");
    } catch (error) {
      if (signal.aborted) return;
      console.error("Could not prepare the surface preview:", error);
      showStatus("error");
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
    open(button);
  }));
  [sizes, state, orientation].forEach((control) => control.addEventListener("change", () => void prepare()));

  launch.addEventListener("click", () => {
    const pattern = selected?.dataset.surfacePattern;
    const size = selectedSize();
    if (!pattern || !size) return;
    if (safari || samsung) {
      const destination = new URL(location.href);
      destination.searchParams.set("ar-pattern", pattern);
      destination.searchParams.set("ar-size", size);
      destination.searchParams.set("ar-state", state.value);
      destination.searchParams.set("ar-orientation", orientation.value);
      location.href = safari ? safariArUrl(destination.href) : samsungInternetArIntent(destination.href);
      return;
    }
    if (viewer.canActivateAR) {
      // Native launch must begin in the original click to retain user activation.
      void viewer.activateAR().catch(() => showStatus("unavailable"));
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
    open(requested);
  }
}
