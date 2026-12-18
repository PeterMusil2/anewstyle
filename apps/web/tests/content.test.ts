/**
 * Content the site depends on: what the CMS saves must render.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import cms from "@anew/content/gallery-cms.json";
import imageManifest from "../src/data/image-manifest.json";
import materialOverview from "@anew/content/material-overview.json";
import prices from "@anew/content/prices.json";
import products from "@anew/content/products.json";
import stoneHero from "@anew/content/stone-hero.json";
import mineralHero from "@anew/content/mineral-hero.json";
import { faqItems } from "../src/lib/faq";
import { getGalleryItems } from "../src/lib/gallery";
import {
  detectSamsungArDevice,
  heroArTextures,
  isAndroidArDevice,
  isAppleQuickLookDevice,
  isSamsungArFallback,
  isSamsungInternet,
  mineralArModelPath,
  PANEL_AR_PLACEMENT,
  panelArModes,
  panelArModelPath,
  panelArPlacementForDevice,
  panelArQuickLookModelPath,
  panelArViewerStyle,
  safariArUrl,
  samsungInternetArIntent,
  shouldOpenArInSafari,
  shouldOpenArInSamsungInternet,
  STONE_AR_MODEL_PATH,
  waitForArAvailability,
} from "../src/lib/panel-ar";

const toNumber = (value: string) => Number(value.replace(/\s/g, ""));
const SIZES = ["l", "xl", "xxl", "xxxl"] as const;
const publicFile = (path: string) => existsSync(`public${path}`);

const readGlb = (path: string) => {
  const bytes = readFileSync(path);
  const jsonLength = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString("utf8").trimEnd());
  const binOffset = 20 + jsonLength + 8;
  return { bytes, json, binOffset };
};

const embeddedGlbImages = (path: string) => {
  const { bytes, json, binOffset } = readGlb(path);
  return json.images.map((image: { bufferView: number; mimeType: string }) => {
    const view = json.bufferViews[image.bufferView];
    return {
      mimeType: image.mimeType,
      signature: [...bytes.subarray(binOffset + view.byteOffset, binOffset + view.byteOffset + 8)],
    };
  });
};

describe("hero video", () => {
  test("home keeps the original loop and panel branches use their own responsive loops", () => {
    const header = readFileSync("src/components/header/Header.astro", "utf8");
    expect(header).toContain('data-home={home ? "true" : "false"}');
    expect(header).toMatch(/isHome\s*\?\s*"\/videos\/hero-mobile-wide-v2\.mp4"/);
    expect(header).toMatch(/isHome\s*\?\s*"\/videos\/hero-1280\.mp4"/);
    expect(publicFile("/videos/hero-mobile-wide-v2.mp4")).toBe(true);
    expect(publicFile("/videos/hero-1280.mp4")).toBe(true);
    expect(header).toContain('home || !panelCategory ? undefined : panelCategory === "mineral" ? mineralHero : stoneHero');
    expect(header).toContain("data-panel-video-mobile={panelHero?.videoMobile}");
    expect(header).toContain("data-panel-video-desktop={panelHero?.videoDesktop}");
    expect(header).toContain('src={panelHero?.poster ?? "/images/hero/hero-poster-1280.webp"}');
    expect(header).toContain("const source = isMobile ? videoMobile : videoDesktop");
    expect(stoneHero.videoDesktop).toBe("/videos/anewstyle-deluxe-day-night-v20-web.mp4");
    expect(mineralHero.videoDesktop).toBe("/videos/anewstyle-mineral-deluxe-day-night-v20-v2-web.mp4");
    expect(header).toMatch(/class="hero-media absolute inset-0[^"]*"[^>]*>[\s\S]+<Picture\b[\s\S]+id="headerVideo"[^>]+><\/video>\s*<\/div>/);
    expect(header).toMatch(/@media \(max-width: 560px\) \{\s*\.hero-media \{[^}]+block-size: 82svh/);
    expect(header.match(/\.hero-media\s*\{/g)).toHaveLength(1);
    expect(stoneHero.videoMobile.endsWith("-mobile-wide-v2.mp4")).toBe(true);
    expect(mineralHero.videoMobile.endsWith("-mobile-wide-v3.mp4")).toBe(true);
    for (const hero of [stoneHero, mineralHero]) {
      expect(hero.videoMobile).not.toBe(hero.videoDesktop);
      for (const asset of Object.values(hero)) expect(publicFile(asset)).toBe(true);
    }
  });

  test("all three hero posters have generated responsive sizes and priority over video", () => {
    const header = readFileSync("src/components/header/Header.astro", "utf8");
    const posters = ["/images/hero/hero-poster-1280.webp", stoneHero.poster, mineralHero.poster] as const;
    for (const poster of posters) {
      const { avif, webp } = imageManifest[poster];
      for (const variants of [avif, webp]) {
        expect(variants.map(([, width]) => width)).toEqual([400, 640, 960, 1280]);
        for (const [file] of variants) expect(publicFile(file as string)).toBe(true);
      }
    }
    expect(header).toMatch(/<Picture\s[^>]*sizes="100vw"[^>]*loading="eager"[^>]*fetchpriority="high"/);
    const video = header.match(/<video\s[^>]*id="headerVideo"[^>]*>/)?.[0];
    expect(video).toContain('preload="none"');
    expect(video).not.toMatch(/\s(?:src=|autoplay\b)/);
  });

  test("the hero assigns its source only when visible and after a direct section jump", () => {
    const header = readFileSync("src/components/header/Header.astro", "utf8");
    const setup = header.slice(header.indexOf("function initHeaderVideo"), header.indexOf("function initHeader()"));
    expect(setup).toContain("let inView = false");
    expect(setup).toMatch(/const play = async \(retryAfterPause = true\) => \{\s*if \([^\n]*!inView[^\n]*waitingForSection[^\n]*\) return;[\s\S]+video\.src = source;\s*await video\.play\(\)/);
    expect(setup.match(/video\.src\s*=/g)).toHaveLength(1);
    expect(setup).toContain("entry.intersectionRatio >= 0.05");
    expect(setup).toMatch(/let waitingForSection = !!fragment && !fragment\.contains\(video\)/);
    expect(setup).toMatch(/if \(inView\) void play\(\);\s*else \{\s*waitingForSection = false;\s*video\.pause\(\)/);
    expect(setup).toContain('(prefers-reduced-motion: reduce)');
    expect(setup).toMatch(/retryAfterPause && error instanceof DOMException && error\.name === "AbortError"[\s\S]+if \(interrupted\) void play\(false\)/);
  });

  test("mineral mobile hero has the AR CTA and its default mineral texture", () => {
    const header = readFileSync("src/components/header/Header.astro", "utf8");
    expect(header).toContain('id="headerArButton"');
    expect(header).toContain("{t('header.btnAr')}");
    expect(header).toContain('mineralArModelPath(headerMineralTexture)');
    expect(header).toContain('wrap-anywhere text-[clamp(1.75rem,8vw,3rem)] sm:max-w-4xl sm:text-6xl lg:text-7xl');
    expect(publicFile(STONE_AR_MODEL_PATH)).toBe(true);
    expect(publicFile("/images/patterns/mineral-2.png")).toBe(true);
  });

  test("Android hero uses matching ON and OFF photos for both panel materials", () => {
    const header = readFileSync("src/components/header/Header.astro", "utf8");
    expect(heroArTextures()).toEqual(heroArTextures("stone"));
    for (const category of ["stone", "mineral"] as const) {
      const textures = heroArTextures(category);
      expect(textures.off).not.toBe(textures.on);
      expect(publicFile(textures.off)).toBe(true);
      expect(publicFile(textures.on)).toBe(true);
    }
    expect(isAndroidArDevice("Mozilla/5.0 (Linux; Android 16) SamsungBrowser/28.0")).toBe(true);
    expect(isAndroidArDevice("Mozilla/5.0 (iPhone) CriOS/138.0")).toBe(false);
    expect(header).toContain('id="arLightingOptions" hidden');
    expect(header).toContain("if (lightingOptions) lightingOptions.hidden = !android");
    expect(header).toContain('viewer.toggleAttribute("data-ar-dim-camera", lit)');
    expect(header).toContain("let useOrientationStep = handoffRequested || directAndroid");
  });

  test("panel AR uses wall anchoring and Android-compatible baked models", async () => {
    const header = await Bun.file("src/components/header/Header.astro").text();
    const preview = await Bun.file("src/components/product/SurfacePreview.astro").text();
    const previewClient = await Bun.file("src/lib/surface-preview.ts").text();

    expect(PANEL_AR_PLACEMENT).toBe("wall");
    expect(panelArModes()).toBe("webxr quick-look");
    expect(panelArModes()).not.toContain("scene-viewer");
    expect(STONE_AR_MODEL_PATH).toContain("_unlit.glb");
    expect(panelArViewerStyle(false)).toContain("pointer-events:none;z-index:-1");
    expect(panelArViewerStyle(true)).toContain("pointer-events:auto;z-index:2147483647");
    expect(header).toContain('data-ar-placement={PANEL_AR_PLACEMENT}');
    expect(header).toContain('data-ar-modes={panelArModes()}');
    expect(header).toContain('await waitForArAvailability(');
    expect(panelArViewerStyle(false)).toContain('width:100vw;height:100svh');
    expect(header).not.toContain('height:100svh;opacity:0');
    expect(header).toContain('arViewer.style.cssText = panelArViewerStyle(true)');
    expect(header).toContain('status === "not-presenting"');
    expect(header).toContain('void arViewer.activateAR()');
    expect(header).toContain('window.location.href = safariArUrl(window.location.href)');
    expect(header).toContain('window.location.href = samsungInternetArIntent(window.location.href)');
    expect(header).toContain('id="arHandoffOverlay"');
    expect(header).toContain('id="arHandoffButton"');
    expect(header).toContain('data-safari={t("header.arHandoffSafariHint")}');
    expect(header).toContain('data-samsung={t("header.arHandoffSamsungHint")}');
    expect(header).toContain('handoffButton?.addEventListener("click", activatePreparedAR)');
    expect(header).toContain('name="arOrientation" value="0" checked');
    expect(header).toContain('name="arOrientation" value="90"');
    expect(header).toContain('panelArModelPath(portraitModelPath, selectedLandscape())');
    expect(header).toContain('orientationInputs.forEach((input) => input.addEventListener("change", () => { void loadSelectedModel?.(); }))');
    expect(header).not.toContain('id="arRotationControlsTemplate"');
    expect(header).toContain('status === "failed"');
    expect(header).toContain('role="status"');
    expect(preview).toContain('ar-modes={panelArModes()}');
    expect(previewClient).toContain('viewer.toggleAttribute("data-ar-dim-camera", isAndroid && lighting !== "off")');
    expect(previewClient).toContain('viewer.toggleAttribute("data-ar-baked-halo", isAndroid && lighting === "deluxe")');
    expect(previewClient).toContain('const landscape = orientation.value === "90" && !quickLook;');
    expect(previewClient).toContain('viewer.iosSrc = surfaceModelPath');
    expect(previewClient).toContain('destination.searchParams.set("ar-size", size)');
    expect(previewClient).toContain('destination.searchParams.set("ar-ral", surfaceFrame(frame.value))');
    expect(previewClient).toContain('frame.value = surfaceFrame(query.get("ar-ral"))');
    expect(previewClient).toContain('launchPanelQuickLook(viewer.iosSrc)');
    expect(header).toContain('launchPanelQuickLook(arViewer.iosSrc)');
    expect(header).toContain('const handoffRequested = !patternHandoff');
    const sourceModel = readGlb("public/3d/products/Rockfoil_DARKGOLD_3D_vertical.glb");
    const stoneArModel = readGlb(`public${STONE_AR_MODEL_PATH}`);
    expect(stoneArModel.json.extensionsUsed).toContain("KHR_materials_unlit");
    expect(stoneArModel.json.materials.every(
      (material: { extensions?: Record<string, unknown> }) => material.extensions?.KHR_materials_unlit,
    )).toBe(true);
    const sourceImageViews = new Set<number>(
      sourceModel.json.images.map((image: { bufferView: number }) => image.bufferView),
    );
    for (const pattern of products.mineral) {
      const modelPath = `public${mineralArModelPath(pattern.image)}`;
      expect(existsSync(modelPath), pattern.image).toBe(true);
      const quickLook = readFileSync(`public${panelArQuickLookModelPath(mineralArModelPath(pattern.image), false)}`);
      expect(quickLook.readUInt32LE(0), pattern.image).toBe(0x04034b50);
      const images = embeddedGlbImages(modelPath);
      expect(images.length).toBeGreaterThan(0);
      for (const image of images) {
        expect(image.mimeType).toBe("image/png");
        expect(image.signature).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
      }
      const bakedModel = readGlb(modelPath);
      expect(bakedModel.json.extensionsUsed).toContain("KHR_materials_unlit");
      expect(bakedModel.json.materials.every(
        (material: { extensions?: Record<string, unknown> }) => material.extensions?.KHR_materials_unlit,
      )).toBe(true);
      sourceModel.json.bufferViews.forEach((sourceView: { byteOffset: number; byteLength: number }, index: number) => {
        if (sourceImageViews.has(index)) return;
        const bakedView = bakedModel.json.bufferViews[index];
        const sourceBytes = sourceModel.bytes.subarray(
          sourceModel.binOffset + sourceView.byteOffset,
          sourceModel.binOffset + sourceView.byteOffset + sourceView.byteLength,
        );
        const bakedBytes = bakedModel.bytes.subarray(
          bakedModel.binOffset + bakedView.byteOffset,
          bakedModel.binOffset + bakedView.byteOffset + bakedView.byteLength,
        );
        expect(bakedBytes.equals(sourceBytes), `${pattern.image} bufferView ${index}`).toBe(true);
      });
    }
  });

  test("AR orientation choices use physically rotated wall models", () => {
    expect(panelArModelPath(STONE_AR_MODEL_PATH, false)).toBe(STONE_AR_MODEL_PATH);
    expect(panelArModelPath(STONE_AR_MODEL_PATH, true)).toContain("_horizontal_unlit.glb");
    expect(() => panelArModelPath("/model.glb", true)).toThrow();

    const portraitPaths = [STONE_AR_MODEL_PATH, ...products.mineral.map((pattern) => mineralArModelPath(pattern.image))];
    for (const portraitPath of portraitPaths) {
      const landscapePath = panelArModelPath(portraitPath, true);
      expect(publicFile(landscapePath), landscapePath).toBe(true);
      const landscapeModel = readGlb(`public${landscapePath}`).json;
      const root = landscapeModel.nodes[landscapeModel.scenes[landscapeModel.scene ?? 0].nodes[0]];
      expect(root.name).toBe("AR landscape orientation");
      expect(root.rotation).toEqual([0, 0, Math.SQRT1_2, Math.SQRT1_2]);
      expect(root.children.length).toBeGreaterThan(0);
    }
  });

  test("only Samsung phones hand AR off to Samsung Internet, without a fallback loop", async () => {
    const chromeAndroid = "Mozilla/5.0 (Linux; Android 16; K) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36";
    const chromeSamsung = chromeAndroid.replace("; K)", "; SM-S918B)");
    const chromePixel = chromeAndroid.replace("; K)", "; Pixel 9)");
    const samsungInternet = `${chromeAndroid} SamsungBrowser/29.0`;
    const samsungBrands = [{ brand: "Samsung Internet" }];

    expect(shouldOpenArInSamsungInternet(chromeSamsung, "")).toBe(true);
    expect(shouldOpenArInSamsungInternet(chromePixel, "")).toBe(false);
    expect(shouldOpenArInSamsungInternet(chromeAndroid, "")).toBe(false);
    expect(shouldOpenArInSamsungInternet(samsungInternet, "", true)).toBe(false);
    expect(isSamsungInternet(chromeAndroid, samsungBrands)).toBe(true);
    expect(shouldOpenArInSamsungInternet(chromeAndroid, "", true, samsungBrands)).toBe(false);
    expect(shouldOpenArInSamsungInternet(chromeSamsung, "?ar-direct=1")).toBe(false);
    expect(shouldOpenArInSamsungInternet(chromeSamsung, "?ar-handoff=1&ar-browser=samsung")).toBe(false);
    expect(shouldOpenArInSamsungInternet(chromeSamsung, "?ar-samsung-unavailable=1")).toBe(false);
    expect(shouldOpenArInSamsungInternet("Mozilla/5.0 (iPhone)", "")).toBe(false);

    let queries = 0;
    const reducedChromeSamsung = {
      userAgent: chromeAndroid,
      userAgentData: {
        platform: "Android",
        async getHighEntropyValues(hints: string[]) {
          expect(hints).toEqual(["model"]);
          queries++;
          return { model: "SM-S918B" };
        },
      },
    };
    const [heroSamsung, surfaceSamsung] = await Promise.all([
      detectSamsungArDevice(reducedChromeSamsung),
      detectSamsungArDevice(reducedChromeSamsung),
    ]);
    expect(queries).toBe(1);
    expect(heroSamsung).toBe(true);
    expect(surfaceSamsung).toBe(true);
    expect(shouldOpenArInSamsungInternet(chromeAndroid, "", heroSamsung)).toBe(true);
    expect(isAndroidArDevice("Mozilla/5.0", reducedChromeSamsung.userAgentData.platform)).toBe(true);
    expect(await detectSamsungArDevice({ userAgent: chromeAndroid })).toBe(false);
    expect(await detectSamsungArDevice({
      userAgent: chromeAndroid,
      userAgentData: { getHighEntropyValues: async () => ({ model: "Pixel 9" }) },
    })).toBe(false);
    expect(await detectSamsungArDevice({
      userAgent: chromeAndroid,
      userAgentData: { getHighEntropyValues: async () => { throw new Error("Unavailable"); } },
    })).toBe(false);

    const selection = "ar-pattern=stone-1&ar-size=l-xxl&ar-state=deluxe&ar-orientation=90&ar-ral=280M";
    const page = `https://example.com/panely/?${selection}`;
    const intent = samsungInternetArIntent(`${page}&ar-browser=old&ar-handoff=1&ar-direct=1&ar-samsung-unavailable=1#products`);
    expect(intent).toStartWith(`intent://example.com/panely/?${selection}&ar-handoff=1&ar-browser=samsung#Intent;scheme=https;`);
    expect(intent).toContain("package=com.sec.android.app.sbrowser");
    const fallback = new URL(decodeURIComponent(intent.split("S.browser_fallback_url=")[1].split(";")[0]));
    expect(fallback.href).toBe(`${page}&ar-direct=1&ar-samsung-unavailable=1`);
    expect(isSamsungArFallback(fallback.search)).toBe(true);
  });

  test("Chrome and the Google app on iOS hand AR off to Safari without looping", () => {
    const chromeIos = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 CriOS/140.0 Mobile/15E148 Safari/604.1";
    const googleAppIos = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 GSA/384.0 Mobile/15E148 Safari/604.1";
    const safariIos = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 Version/18.6 Mobile/15E148 Safari/604.1";

    expect(shouldOpenArInSafari(chromeIos, "?v=test")).toBe(true);
    expect(shouldOpenArInSafari(googleAppIos, "?v=test")).toBe(true);
    expect(shouldOpenArInSafari(safariIos, "?v=test")).toBe(false);
    expect(shouldOpenArInSafari(chromeIos, "?v=test&ar-browser=safari")).toBe(false);
    expect(shouldOpenArInSafari(chromeIos, "?v=test&ar-direct=1")).toBe(false);

    expect(safariArUrl("https://example.com/panely/?v=test#products")).toBe(
      "x-safari-https://example.com/panely/?v=test&ar-handoff=1&ar-browser=safari",
    );
  });

  test("Quick Look uses a reliable floor anchor while Android keeps wall placement", async () => {
    const header = await Bun.file("src/components/header/Header.astro").text();
    const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile Safari/604.1";
    const ipadDesktopMode = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15";
    const android = "Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36";

    expect(panelArPlacementForDevice(iphone)).toBe("floor");
    expect(panelArPlacementForDevice(ipadDesktopMode, 5)).toBe("floor");
    expect(panelArPlacementForDevice(ipadDesktopMode, 0)).toBe("wall");
    expect(panelArPlacementForDevice(android, 5)).toBe("wall");
    expect(isAppleQuickLookDevice(iphone)).toBe(true);
    expect(isAppleQuickLookDevice(ipadDesktopMode, 5)).toBe(true);
    expect(isAppleQuickLookDevice(android, 5)).toBe(false);
    expect(header).toContain("panelArPlacementForDevice(window.navigator.userAgent, window.navigator.maxTouchPoints)");
  });

  test("Safari Quick Look receives prebuilt USDZ models for both panel orientations", async () => {
    const header = await Bun.file("src/components/header/Header.astro").text();
    const headers = await Bun.file("public/_headers").text();
    const modelPaths = [
      panelArQuickLookModelPath(STONE_AR_MODEL_PATH, false),
      panelArQuickLookModelPath(STONE_AR_MODEL_PATH, true),
      panelArQuickLookModelPath(mineralArModelPath("/images/patterns/mineral-2.png"), false),
      panelArQuickLookModelPath(mineralArModelPath("/images/patterns/mineral-2.png"), true),
    ];

    expect(modelPaths).toEqual([
      "/3d/products/Rockfoil_DARKGOLD_AR_vertical_quicklook.usdz",
      "/3d/products/Rockfoil_DARKGOLD_AR_horizontal_quicklook.usdz",
      "/3d/products/Mineral_02_3D_vertical_quicklook.usdz",
      "/3d/products/Mineral_02_3D_horizontal_quicklook.usdz",
    ]);
    for (const modelPath of modelPaths) {
      const bytes = readFileSync(`public${modelPath}`);
      expect(bytes.byteLength).toBeGreaterThan(100_000);
      expect(bytes.subarray(0, 4).toString("hex")).toBe("504b0304");
    }
    expect(header).toContain('viewer.setAttribute("ios-src", panelArQuickLookModelPath');
    expect(headers).toContain("Content-Type: model/vnd.usdz+zip");
  });

  test("panel AR waits for model-viewer to finish asynchronous capability detection", async () => {
    let checks = 0;
    let waits = 0;
    const available = await waitForArAvailability(
      () => ++checks === 3,
      async () => { waits += 1; },
      5,
      0,
    );

    expect(available).toBe(true);
    expect(checks).toBe(3);
    expect(waits).toBe(2);
  });

  test("panel AR capability detection stops after the configured timeout", async () => {
    let checks = 0;
    let waits = 0;
    const available = await waitForArAvailability(
      () => { checks += 1; return false; },
      async () => { waits += 1; },
      4,
      0,
    );

    expect(available).toBe(false);
    expect(checks).toBe(4);
    expect(waits).toBe(3);
  });
});

describe("gallery", () => {
  test("every visible CMS entry renders (image set or Cloudinary video)", () => {
    const visible = cms.media.filter((entry) => !entry.hidden);
    expect(getGalleryItems().length).toBe(visible.length);
  });

  test("photos and panoramas are repo image sets, videos stay on Cloudinary", () => {
    for (const entry of cms.media) {
      const isSet = /^\/media\/(images|360)\/[^.]+$/.test(entry.media);
      const isVideo = /^https:\/\/res\.cloudinary\.com\/[^/]+\/video\/upload\//.test(entry.media);
      expect(isSet || isVideo, entry.media).toBe(true);
    }
  });

  test("tiles and lightbox point at files that exist", () => {
    for (const item of getGalleryItems()) {
      if (item.type === "video") continue;
      expect(publicFile(item.tile.src), item.tile.src).toBe(true);
      expect(publicFile(item.full), item.full).toBe(true);
    }
  });
});

describe("price list", () => {
  test("every version has a positive price for every size", () => {
    for (const product of prices.products) {
      for (const size of SIZES) expect(toNumber(product.prices[size]), `${product.title} ${size}`).toBeGreaterThan(0);
    }
  });

  test("mineral surcharge is set for every size and grows with the size", () => {
    const values = SIZES.map((size) => toNumber(prices.mineralSurcharge[size]));
    for (const value of values) expect(value).toBeGreaterThan(0);
    expect([...values].sort((a, b) => a - b)).toEqual(values);
  });
});

describe("panel patterns", () => {
  test("labels the product patterns section as stone patterns", async () => {
    const cs = await Bun.file("src/i18n/cs.json").json();
    const en = await Bun.file("src/i18n/en.json").json();
    const component = await Bun.file("src/components/sections/Products.astro").text();

    expect(cs["products.heading"]).toBe("Vzory kamene");
    expect(en["products.heading"]).toBe("Stone patterns");
    expect(cs["products.headingMineral"]).toBe("Vzory minerálních panelů");
    expect(en["products.headingMineral"]).toBe("Mineral panel patterns");
    expect(cs["products.title"]).toBe("Povrchy");
    expect(en["products.title"]).toBe("Surfaces");
    expect(component).toContain('t(panelCategory === "mineral" ? "products.headingMineral" : "products.heading")');
  });

  test("both surface pages share a translated 3D and AR hint", async () => {
    const cs = await Bun.file("src/i18n/cs.json").json();
    const en = await Bun.file("src/i18n/en.json").json();

    const component = await Bun.file("src/components/sections/Products.astro").text();
    expect(component.match(/t\("products\.patternPreviewHint"\)/g)).toHaveLength(1);
    expect(cs["products.patternPreviewHint"]).toMatch(/3D.*AR.*kompatibilním telefonu/);
    expect(en["products.patternPreviewHint"]).toMatch(/3D.*AR.*compatible phone/);
  });

  test("stone pattern note tells visitors how to see available stone patterns", () => {
    expect(products.notes.stone.cs).toContain("v bonusové galerii po odeslání kontaktního formuláře");
    expect(products.notes.stone.en).toContain("in the bonus gallery after submitting the contact form");
    expect(products.notes.mineral.cs).toContain("koncem listopadu 2026");
    expect(products.notes.mineral.en).toContain("at the end of November 2026");
  });

  test("stone patterns have a title and a photo", () => {
    expect(products.items.length).toBeGreaterThan(0);
    for (const item of products.items) {
      expect(item.title.trim().length).toBeGreaterThan(0);
      expect(item.imgLight.length).toBeGreaterThan(0);
    }
  });

  test("mineral patterns have a texture that exists (or a Cloudinary URL)", () => {
    expect(products.mineral.length).toBeGreaterThan(0);
    for (const pattern of products.mineral) {
      const ok = pattern.image.startsWith("https://res.cloudinary.com/") || publicFile(pattern.image);
      expect(ok, pattern.image).toBe(true);
    }
  });
});

describe("home material overview", () => {
  test("shows the individual composition diagrams on their respective panel pages", async () => {
    const component = await Bun.file("src/components/sections/MaterialOverview.astro").text();
    const landing = await Bun.file("src/components/pages/PanelLanding.astro").text();
    const cs = "Transparentní, litý designový panel s vysokým podílem minerálů a hladkým povrchem, o tloušťce 6 mm.";
    const stone = "/images/technologies/konstrukce_sviticiho_panelu_kamenna_dyha2.png";
    const mineral = "/images/technologies/mineral-perspective.png";

    expect(materialOverview.mineral.technology.cs).toBe(cs);
    expect(materialOverview.mineral.technology.en).toContain("cast design panel");
    expect(component).not.toContain("konstrukce_sviticiho_panelu_kamenna_dyha-mineral.png");
    for (const image of [stone, mineral]) {
      expect(publicFile(image)).toBe(true);
      expect(landing).toContain(image);
      expect(component).not.toContain(image);
    }
    expect(landing).toContain("t(\"tech.stone4\")");
    for (const alt of Object.values(materialOverview.materialComposition)) {
      for (const text of Object.values(alt)) expect(text.trim()).not.toBe("");
    }
  });

  test("renders one shared construction image and preserves the two alternative front layers and layers 2–6", async () => {
    const component = await Bun.file("src/components/sections/MaterialOverview.astro").text();
    const image = "/images/technologies/konstrukce_sviticiho_panelu-1a-1b.png";

    expect(component.match(/<Picture src="\/images\/technologies\/konstrukce_sviticiho_panelu-1a-1b\.png"/g)).toHaveLength(1);
    expect(component).not.toContain("konstrukce_sviticiho_panelu_matna2.png");
    expect(component).not.toContain("konstrukce_sviticiho_mineralniho_panelu.png");
    expect(publicFile(image)).toBe(true);
    const shared = imageManifest[image];
    const stoneOnly = imageManifest["/images/technologies/konstrukce_sviticiho_panelu.avif"];
    const stoneOnlyPaths = new Set([...stoneOnly.avif, ...stoneOnly.webp].map(([url]) => url));
    for (const [url] of [...shared.avif, ...shared.webp]) {
      expect(stoneOnlyPaths.has(url)).toBe(false);
      expect(publicFile(String(url))).toBe(true);
    }
    expect(materialOverview.sharedConstruction.stoneLayer.cs).toBe("Transparentní kamenná dýha");
    expect(materialOverview.sharedConstruction.mineralLayer.cs).toBe("Transparentní minerální panel");
    for (const description of Object.values(materialOverview.sharedConstruction.description)) {
      expect(description.match(/\*\*[^*]+\*\*/g)).toHaveLength(2);
    }
    expect(component).toContain("inlineMarkdown(description)");
    expect(component).toContain('{ number: "1A", label: localized(sharedConstruction.stoneLayer');
    expect(component).toContain('{ number: "1B", label: localized(sharedConstruction.mineralLayer');
    for (const number of ["2", "3", "4", "5", "6"]) expect(component).toContain(`number: "${number}"`);
    expect(materialOverview.sharedConstruction.imageHeading.cs).toBe("Konstrukce svítícího panelu Anew Style");
  });

});

describe("panel landing material cards", () => {
  test("shows category-specific consumption and luminance cards on both panel pages", async () => {
    const panelLanding = await Bun.file("src/components/pages/PanelLanding.astro").text();
    const cs = await Bun.file("src/i18n/cs.json").json();
    const en = await Bun.file("src/i18n/en.json").json();

    expect(panelLanding).toContain("{material.consumption}");
    expect(panelLanding).toContain("{material.luminance}");
    expect(materialOverview.stone.consumption.cs).toBe("Od 74W u velikosti L.");
    expect(materialOverview.stone.luminance.cs).toBe("Jas (luminance) od 200 cd/m2, podle kresby kamene");
    expect(materialOverview.mineral.consumption.cs).toBe("Od 35W u velikosti L.");
    expect(materialOverview.mineral.luminance.cs).toBe("Jas (luminance) od 500 cd/m2, podle propustnosti vzoru minerálního panelu");
    expect(cs["panelPage.materialConsumption"]).toBe("Spotřeba");
    expect(cs["panelPage.materialLuminance"]).toBe("Svítivost");
    expect(en["panelPage.materialConsumption"]).toBe("Power consumption");
    expect(en["panelPage.materialLuminance"]).toBe("Luminance");
  });
});

describe("price navigation", () => {
  test("offers both category price lists from home and panel navigation", async () => {
    const nav = await Bun.file("src/components/nav/Nav.astro").text();
    const priceNav = await Bun.file("src/components/nav/PriceNavItem.astro").text();
    const normalizedNav = nav.replace(/\r\n/g, "\n");

    expect(nav).toContain("<PriceNavItem lang={lang} />");
    expect(nav).toContain('<PriceNavItem lang={lang} variant="panel" />');
    expect(normalizedNav).not.toContain("comparisonLink");
    expect(normalizedNav).not.toContain('t("nav.products")');
    expect(nav).toContain('<InfoNavItem lang={lang} />');
    expect(nav).toContain('<InfoNavItem lang={lang} variant="panel" />');
    expect(normalizedNav).not.toContain('href: `${getPanelPagePath(panelCategory, lang)}#price-list`');
    expect(priceNav).toContain('getPanelPagePath("stone", lang)}#price-list');
    expect(priceNav).toContain('getPanelPagePath("mineral", lang)}#price-list');
    expect(priceNav).toContain('t("nav.priceStone")');
    expect(priceNav).toContain('t("nav.priceMineral")');
    const cs = await Bun.file("src/i18n/cs.json").json();
    const en = await Bun.file("src/i18n/en.json").json();
    expect(cs["nav.priceStone"]).toBe("Svítící kamenné panely");
    expect(cs["nav.priceMineral"]).toBe("Svítící minerální panely");
    expect(en["nav.priceStone"]).toBe("Illuminated stone panels");
    expect(en["nav.priceMineral"]).toBe("Illuminated mineral panels");
    expect(priceNav).toContain("data-nav-link");
    expect(priceNav).toContain('data-nav-level="primary"');
    expect(priceNav).toContain('trigger.setAttribute("aria-current", "location")');
    expect(priceNav).toContain('.price-nav-item__trigger[data-active="true"]');
    expect(priceNav).toContain("data-price-nav-option");
    expect(priceNav).toContain('option.setAttribute("aria-current", "location")');
    expect(priceNav).toContain('.price-nav-item__menu a[data-active="true"]');
    expect(priceNav).toContain('.price-nav-item__menu a[data-active="true"]:is(:hover, :focus-visible)');
    expect(priceNav).toContain('.price-nav-item__trigger[data-active="true"]:is(:hover, :focus-visible)');
    expect(priceNav).toContain('hover:text-gold-light');
    expect(priceNav).toContain('data-nav-level="secondary"');
  });

  test("keeps the active navigation destination gold while retaining hover styling", async () => {
    const nav = await Bun.file("src/components/nav/Nav.astro").text();
    const navItem = await Bun.file("src/components/nav/NavItem.astro").text();

    expect(nav).toContain('document.querySelectorAll<HTMLAnchorElement>(".site-nav [data-nav-link]")');
    expect(nav).toContain('link.setAttribute("aria-current", targetUrl.hash ? "location" : "page")');
    expect(nav).toContain('window.addEventListener("scroll", updateActiveNavLinks, { passive: true })');
    expect(navItem).toContain('a[data-active="true"]');
    expect(navItem).toContain('a[data-active="true"]:is(:hover, :focus-visible)');
    expect(navItem).toContain("hover:text-gold-light");
  });

  test("switches to the desktop navigation at the preview's desktop width", async () => {
    const nav = await Bun.file("src/components/nav/Nav.astro").text();

    expect(nav).toContain('class="hidden items-center gap-3 min-[1200px]:flex 2xl:gap-8"');
    expect(nav).toContain('hover:text-gold min-[1200px]:hidden"');
    expect(nav).toMatch(/id="mobile-menu"[\s\S]*?class="[^"]+min-\[1200px\]:hidden"/);
  });
});

describe("price list category labels", () => {
  test("renders the format introduction only for stone pricing", async () => {
    const priceList = await Bun.file("src/components/sections/PriceList.astro").text();

    expect(priceList).toMatch(/previewCategories\.includes\("stone"\) && <p data-price-type="stone">\s*<span>\{t\("price\.desc2"\)\}/);
    expect(priceList).not.toContain("price.desc4Mineral");
  });

  test("uses the same responsive price card layout for stone and mineral pricing", async () => {
    const priceList = await Bun.file("src/components/sections/PriceList.astro").text();

    expect(priceList).toContain('class="hidden min-h-10 text-sm text-fg-muted sm:block short:hidden"');
    expect(priceList).toContain("sm:line-clamp-2 sm:min-h-10 short:hidden");
    expect(priceList).not.toContain("data-price-display");
    expect(priceList).toContain('html:not([data-panel-category="mineral"])');
  });

  test("shows the specific panel category in each branch instead of the generic label", async () => {
    const priceList = await Bun.file("src/components/sections/PriceList.astro").text();

    expect(priceList).toContain('{panelCategory ? panelCategory === "mineral" ? t("price.categoryMineral") : t("price.categoryStone") : t("price.eyebrow")}');
  });

  test("mineral custom-size offer uses the concise custom production description", async () => {
    const priceList = await Bun.file("src/components/sections/PriceList.astro").text();
    const cs = await Bun.file("src/i18n/cs.json").json();
    const en = await Bun.file("src/i18n/en.json").json();

    expect(priceList).toContain('{panelCategory === "mineral" ? t("price.customDescMineral") : t("price.customDesc")}');
    expect(cs["price.customDescMineral"]).toBe("Nabízíme zákaznickou výrobu na míru.");
    expect(en["price.customDescMineral"]).toBe("We offer custom-made production.");
  });
});

describe("homepage navigation", () => {
  test("keeps core links visible and groups supporting pages under Information", async () => {
    const nav = await Bun.file("src/components/nav/Nav.astro").text();
    const infoNav = await Bun.file("src/components/nav/InfoNavItem.astro").text();

    expect(nav).not.toContain('t("nav.technologies")');
    expect(nav).not.toContain('t("nav.features")');
    expect(infoNav).toMatch(/const sectionLinks = \[[\s\S]*?#technologies[\s\S]*?#features[\s\S]*?\];/);
    expect(infoNav.indexOf("sectionLinks.map")).toBeLessThan(infoNav.indexOf('class="info-nav-item__surface-item"'));
    expect(nav).toContain('text: t("nav.contact")');
    expect(infoNav).not.toContain('t("nav.gallery")');
    expect(nav).toContain('text: t("nav.gallery")');
    expect(infoNav).toContain('t("nav.faq")');
    expect(infoNav).toContain('t("nav.manual")');
    expect(infoNav).toContain('href: `${basePath}/#faq`');
    expect(infoNav).toContain('getPanelPagePath("stone", lang)}#products`');
    expect(infoNav).toContain('getPanelPagePath("mineral", lang)}#products`');
    expect(infoNav).toContain('t("nav.surfaceStone")');
    expect(infoNav).toContain('t("nav.surfaceMineral")');
    const cs = await Bun.file("src/i18n/cs.json").json();
    const en = await Bun.file("src/i18n/en.json").json();
    expect(cs["nav.products"]).toBe("Povrchy");
    expect(cs["nav.surfaceStone"]).toBe("Kamenné");
    expect(cs["nav.surfaceMineral"]).toBe("Minerální");
    expect(en["nav.products"]).toBe("Surfaces");
    expect(en["nav.surfaceStone"]).toBe("Stone");
    expect(en["nav.surfaceMineral"]).toBe("Mineral");
  });

  test("matches mobile dropdown headings to nav typography and auto-closes desktop menus", async () => {
    const nav = await Bun.file("src/components/nav/Nav.astro").text();
    const panelSwitch = await Bun.file("src/components/nav/PanelNavSwitch.astro").text();
    const infoNav = await Bun.file("src/components/nav/InfoNavItem.astro").text();
    const priceNav = await Bun.file("src/components/nav/PriceNavItem.astro").text();

    for (const component of [panelSwitch, infoNav, priceNav]) {
      expect(component).toContain('data-nav-level="primary"');
      expect(component).toContain('data-nav-level="secondary"');
    }
    expect(nav).toContain('(min-width: 1200px) and (hover: hover) and (pointer: fine)');
    expect(nav).toContain('menu?.querySelectorAll<HTMLDetailsElement>("details")');
    expect(nav).toContain('const mobileHover = window.matchMedia("(max-width: 1199px) and (hover: hover) and (pointer: fine)")');
    expect(nav).toContain('const closeMobileDropdownTree = (root: HTMLDetailsElement)');
    expect(nav).toContain("[scrollbar-gutter:stable]");
    expect(infoNav).toMatch(/\.info-nav-item__chevron \{[^}]+pointer-events: none/);
    expect(nav).toContain('details.addEventListener("pointerleave", (event) =>');
    expect(nav).toContain('if (mobileHover.matches && event.pointerType === "mouse") closeMobileDropdownTree(details);');
    expect(nav).toContain('menu?.addEventListener("click"');
    expect(nav).toContain('target.closest("summary")');
    expect(nav).toContain('clickedDropdown.querySelector(":scope > summary")');
    expect(nav).toContain('details.contains(clickedDropdown)');
    expect(nav).toContain('clickedDropdown.contains(details)');
    expect(nav).toContain('target.closest("[data-nav-link]")');
    expect(nav).toContain('menu?.addEventListener("toggle"');
    expect(nav).toContain('menu.matches(":popover-open")');
    expect(nav).toContain('details.addEventListener("pointerenter"');
    expect(nav).toContain('details.addEventListener("pointerleave"');
    expect(nav).toContain('window.addEventListener("scroll"');
    expect(nav).toContain('details.addEventListener("focusout"');
    expect(nav).toContain('event.key === "Escape"');
    expect(infoNav).toMatch(/\.info-nav-item--bar \.info-nav-item__submenu \{[^}]+inset-inline-start: 100%/);
    expect(infoNav).toMatch(/\[data-flyout-left\] > \.info-nav-item__submenu \{[^}]+inset-inline-end: 100%/);
    expect(nav).toContain("right + width > document.documentElement.clientWidth && left >= width");
    expect(priceNav).not.toContain('"absolute inset-inline-start-0 top-full z-50 mt-2');
  });

  test("uses one desktop and mobile menu on home and both panel pages", async () => {
    const nav = await Bun.file("src/components/nav/Nav.astro").text();
    const desktopStart = nav.indexOf('<ul class="hidden items-center gap-3 min-[1200px]:flex 2xl:gap-8">');
    const desktop = nav.slice(desktopStart, nav.indexOf("</ul>", desktopStart));
    const mobileStart = nav.indexOf('<ul class="flex flex-col">');
    const mobile = nav.slice(mobileStart, nav.indexOf("</ul>", mobileStart));

    for (const menu of [desktop, mobile]) {
      expect(menu).toContain("<PanelNavSwitch");
      expect(menu).toContain("<PriceNavItem");
      expect(menu).toContain("<NavItem {...contactLink}");
      expect(menu).toContain("<InfoNavItem");
      expect(menu).not.toContain("comparisonLink");
      expect(menu).not.toContain('t("nav.products")');
    }
    expect(nav).not.toContain("const links = panelCategory");
  });
});

describe("home lighting comparison", () => {
  test("keeps shared controls above both panels on mobile and beside them on desktop", async () => {
    const component = await Bun.file("src/components/sections/HomeShowcase.astro").text();
    const cs = await Bun.file("src/i18n/cs.json").json();
    const en = await Bun.file("src/i18n/en.json").json();
    const controlsAt = component.indexOf('name="home-showcase-state"');
    const panelsAt = component.indexOf("class=\"grid grid-cols-2 items-stretch");

    expect(controlsAt).toBeGreaterThan(-1);
    expect(panelsAt).toBeGreaterThan(controlsAt);
    expect(component).toContain("home-showcase-comparison mx-auto flex w-full max-w-6xl flex-col gap-2 sm:gap-3 lg:contents");
    expect(component).toMatch(/<fieldset[^>]+lg:col-start-1 lg:row-start-2/);
    expect(component).toContain("lg:col-start-2 lg:row-span-2 lg:row-start-1");
    expect(component).toContain("--stage-width: clamp(8rem, calc((100svh - 15rem) / 1.36), 19rem)");
    expect(component).toContain("margin-block-end: min(38%, calc(var(--stage-width) * 0.38))");
    expect(component).not.toContain("home.showcaseStateHint");
    expect(cs["home.showcaseStateHint"]).toBeUndefined();
    expect(en["home.showcaseStateHint"]).toBeUndefined();
  });

  test("places each panel link and material caption below its image", async () => {
    const component = await Bun.file("src/components/sections/HomeShowcase.astro").text();
    const stoneButtonAt = component.indexOf('<Button href={stoneHref}');
    const mineralButtonAt = component.indexOf('<Button href={mineralHref}');
    const controlsAt = component.indexOf('name="home-showcase-state"');
    const panelsAt = component.indexOf("class=\"grid grid-cols-2 items-stretch");

    expect(stoneButtonAt).toBeGreaterThan(-1);
    expect(mineralButtonAt).toBeGreaterThan(stoneButtonAt);
    expect(controlsAt).toBeLessThan(panelsAt);
    expect(panelsAt).toBeLessThan(stoneButtonAt);
    expect(stoneButtonAt).toBeLessThan(mineralButtonAt);
    expect(component.slice(stoneButtonAt, mineralButtonAt)).toContain('href={stoneHref} size="sm"');
    expect(component.slice(mineralButtonAt)).toContain('href={mineralHref} size="sm"');
    expect(component.slice(stoneButtonAt, mineralButtonAt)).toContain("home.openStone");
    expect(component.slice(stoneButtonAt, mineralButtonAt)).toContain("header.stoneMaterial");
    expect(component.slice(mineralButtonAt)).toContain("home.openMineral");
    expect(component.slice(mineralButtonAt)).toContain("header.mineralMaterial");
    expect(component).toMatch(/margin-block-end: 62%;\s+overflow: visible;/);
    expect(component).toMatch(/width: 118\.1%;\s+height: 59\.04%;/);
    expect(component).toMatch(/top: 62%;\s+width: 118\.1%;/);
    expect(component).toMatch(/top: 126%;\s+width: 59\.04%;/);
  });

  test("keeps showcase panels close in size and preserves the reflection gap", async () => {
    const component = await Bun.file("src/components/sections/HomeShowcase.astro").text();

    expect(component).toMatch(/width: 100\.65%;\s+height: 51\.55%;/);
    expect(component).toMatch(/width: 53\.7%;\s+height: 104\.85%;/);
    expect(component).toMatch(/width: 118\.1%;\s+height: 59\.04%;/);
    expect(component).toMatch(/width: 61\.5%;\s+height: 123%;/);
    expect(component).toContain("transform: translate(-50%, -50%);");
    expect(component).toMatch(/\.showcase__stone-states \[data-state\]\) \{\s+top: 53%;/);
    expect(component).toContain("top: 110.5%;");
    expect(component).toContain("top: 108.3%;");
    expect(component).toContain("top: 128.5%;");
    expect(component).toContain("top: 126%;");
    expect(component).toContain("border border-transparent bg-transparent");
    expect(component).toMatch(/\.showcase__mineral-reflection\) \{\s+background: transparent;\s+border: 0;/);
    expect(component).not.toContain("bg-ink ring-1 ring-line");
  });
});

describe("home section rhythm", () => {
  test("reduces top spacing for anchored sections on home and both panel routes", async () => {
    const styles = await Bun.file("src/styles/global.css").text();

    expect(styles).toContain("main > section[id]:not(#panel-material):not(.pricing):target {");
    expect(styles).toContain("padding-block-start: 1rem;");
    expect(styles).toContain("main > section#panel-material:target > .container-page");
    expect(styles).toContain("main > section.pricing:target > .price-catalog > .container-page:first-child");
    expect(styles).toContain("main > section#gallery,");
    expect(styles).toContain("main > section#manual,");
    expect(styles).toContain("main > section.faq-standalone {");
  });

  test("comparison table header sticks directly under the main navigation on every screen size", async () => {
    const table = await Bun.file("src/components/sections/HomeEquipmentComparison.astro").text();
    const styles = await Bun.file("src/styles/global.css").text();

    // Both header cells (feature column + the three tiers) use the nav height as their sticky offset.
    expect(table.match(/sticky top-\(--nav-height\) z-10/g)?.length).toBe(2);
    // Same variable the navigation bar itself is sized with, so they can never drift apart.
    expect(await Bun.file("src/components/nav/Nav.astro").text()).toContain("h-(--nav-height)");
    expect(styles).toContain("--nav-height: 4.5rem;");
    expect(styles).toContain("--nav-height: 5.5rem;");
  });

  test("uses shared section spacing and keeps anchor jumps tight", async () => {
    const styles = await Bun.file("src/styles/global.css").text();

    for (const selector of [
      "main > section#about",
      "main > section#technologies",
      "main > section#features",
      "main > section#day-night",
      "main > section#faq",
      "main > section#contact",
      "main > section#products",
      "main > section#equipment-comparison",
      "main > section#panel-material",
      "main > section.pricing",
    ]) {
      expect(styles).toContain(selector);
    }
    expect(styles).toContain("padding-block: 5rem;");
    expect(styles).toContain("padding-block: 7.5rem;");
    // Jumping to a section (#technologies, #contact, …) still lands close under the header.
    expect(styles).toContain("main > section[id]:not(#panel-material):not(.pricing):target {");
    expect(styles).toContain("padding-block-start: 1rem;");
  });

  test("sizes the desktop showcase to keep panels, reflections, and controls in view", async () => {
    const component = await Bun.file("src/components/sections/Showcase.astro").text();

    expect(component).toContain("lg:py-[clamp(2.5rem,7svh,5rem)]");
    expect(component).toContain("lg:aspect-auto lg:h-[min(55svh,38rem)]");
  });

  test("constrains homepage illustrations and puts contact cards side by side on desktop", async () => {
    const [technology, dayNight, contact] = await Promise.all([
      Bun.file("src/components/sections/MaterialOverview.astro").text(),
      Bun.file("src/components/sections/HomeDayNight.astro").text(),
      Bun.file("src/components/sections/Contact.astro").text(),
    ]);

    expect(technology).toMatch(/<figure[^>]+lg:grid-cols-\[minmax\(0,2fr\)_minmax\(0,3fr\)\]/);
    expect(technology).toMatch(/<div class="relative w-full lg:col-start-2 lg:row-start-1">\s*<Picture[\s\S]*?<div class="pointer-events-none absolute inset-0"/);
    expect(technology).toMatch(/<figcaption[^>]+lg:col-start-1 lg:row-start-1/);
    expect(dayNight).toContain("lg:grid-cols-[minmax(0,3fr)_minmax(0,7fr)]");
    expect(dayNight).toMatch(/<fieldset[^>]+lg:col-start-1 lg:row-start-2 lg:grid-cols-1"/);
    expect(dayNight).toMatch(/<figure[^>]+lg:col-start-2 lg:row-span-2 lg:row-start-1/);
    expect(dayNight).toContain('<input type="range"');
    // Contact shares the FAQ grid (golden-ratio columns of container-page): heading and
    // showroom on the left, the roomy form spanning both rows on the right.
    expect(contact).toContain('class="container-page grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.618fr)]');
    expect(contact).toMatch(/<SectionHeader[^>]+lg:col-start-1 lg:row-start-1/);
    expect(contact).toMatch(/<form\s+class="contact-form[^"]+lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:p-10"/);
    expect(contact.match(/data-contact-preview="(?:stone|mineral)"/g)).toHaveLength(2);
    expect(contact).not.toContain("<details>");
    expect(contact).toMatch(/<div class="contact-section__info grid gap-5 sm:grid-cols-2 lg:col-start-1 lg:row-start-2 lg:grid-cols-1 lg:gap-8">[\s\S]*?contact.showroomTitle[\s\S]*?contact.addressTitle/);
    expect(technology).toContain("lg:divide-y lg:divide-line");
    expect(dayNight).toContain("has-checked:bg-gold has-checked:text-ink");
    expect(dayNight).toMatch(/<figure[^>]+lg:p-2/);
    expect(contact.match(/lg:border-x-0 lg:border-b-0 lg:border-t-line-strong lg:bg-transparent/g)).toHaveLength(2);
  });

  test("starts the home day and night comparison at the midpoint", async () => {
    const component = await Bun.file("src/components/sections/HomeDayNight.astro").text();
    expect(component).toContain("const initialPosition = 50;");
    expect(component).toMatch(/<input type="range" min="0" max="100" value=\{initialPosition\}/);
    expect(component).toContain("--ba-position: ${initialPosition}%");
  });

  test("left-aligns the panel heroes without changing the sections below", async () => {
    const [header, pricing, products, landing, gallery] = await Promise.all([
      Bun.file("src/components/header/Header.astro").text(),
      Bun.file("src/components/sections/PriceList.astro").text(),
      Bun.file("src/components/sections/Products.astro").text(),
      Bun.file("src/components/pages/PanelLanding.astro").text(),
      Bun.file("src/components/sections/Showroom.astro").text(),
    ]);
    expect(header).toContain('home ? "items-center text-center lg:items-start lg:text-left" : "items-start text-left"');
    expect(pricing).toMatch(/<header[^>]+text-center[^>]+lg:items-start lg:text-left/);
    expect(products).toMatch(/<SectionHeader[^>]+class="lg:mx-0 lg:items-start lg:text-left\b/);
    expect(landing).toMatch(/<SectionHeader id="panel-material-title"[^>]+class="lg:mx-0 lg:items-start lg:self-start lg:text-left lg:col-span-2/);
    expect(gallery).toMatch(/<SectionHeader[^>]+layout="center"[^>]+class="lg:mx-0 lg:items-start lg:self-start lg:text-left"/);
  });

  test("scales the desktop fan with the available viewport height", async () => {
    const [products, effects] = await Promise.all([
      Bun.file("src/components/sections/Products.astro").text(),
      Bun.file("src/styles/effects.css").text(),
    ]);
    expect(products).toContain("container-page flex flex-col gap-8 lg:gap-4");
    expect(effects).toMatch(/@media \(width >= 64rem\) \{\s*\.product-pattern-fan \{[^}]+--fan-card: clamp\(7rem, calc\(\(100svh - 21rem\) \* 0\.45\), 13rem\)/);
    expect(effects).toContain("min-block-size: calc(var(--fan-card) * 1.67 + 1.5rem)");
    expect(effects).toContain("--fan-card: clamp(5.5rem, 22vw, 8rem)");
  });

  test("manual cards link their entire previews and defer independent video controls", async () => {
    const [manuals, thumbnail] = await Promise.all([
      Bun.file("src/components/sections/Manuals.astro").text(),
      Bun.file("src/components/sections/ManualThumbnail.astro").text(),
    ]);
    expect(manuals).toMatch(/<SectionHeader[^>]+layout="center"[^>]+lg:items-start lg:text-left/);
    expect(manuals).toMatch(/<a\s+href=\{v\.watchUrl\}[^>]+data-manual-card-link[^>]+>\s*<div data-manual-player[^>]*>\s*<ManualThumbnail kind=\{v\.kind\}/);
    expect(manuals).toMatch(/<a\s+href=\{manual\.href\}[^>]+target="_blank"[^>]+data-manual-card-link[^>]+>\s*<div[^>]*>\s*<ManualThumbnail kind="pdf"/);
    expect(manuals).not.toContain("Manual_AnewStyle_Basic_Deluxe.jpg");
    expect(thumbnail).toMatch(/<svg[^>]+viewBox="0 0 320 180"[^>]+aria-hidden="true"[^>]+focusable="false"/);
    expect(manuals).toMatch(/<template>[\s\S]+?<iframe[\s\S]+?autoplay=1[\s\S]+?<\/iframe>[\s\S]+?<\/template>/);
    expect(manuals).toMatch(/<template>[\s\S]+?<video[\s\S]+?preload="none"[\s\S]+?<track\s+kind="captions"[^>]+default\s*\/>/);
    expect(manuals).toMatch(/data-typewriter-src=\{manualCaptionPath\(v\.kind, lang, true\)\}/);
    expect(manuals).toContain('!matchMedia("(prefers-reduced-motion: reduce)").matches');
    expect(manuals).toMatch(/play\.before\(stage\);\s+stage\.replaceChildren\(player\);/);
    expect(manuals).toContain('t("manual.playVideo")');
    expect(manuals).toContain('t("manual.cardCta")');
  });

  test("installation pictograms share a composition and distinguish the mounting hardware", async () => {
    const [thumbnail, cs, en] = await Promise.all([
      Bun.file("src/components/sections/ManualThumbnail.astro").text(),
      Bun.file("src/i18n/cs.json").json(),
      Bun.file("src/i18n/en.json").json(),
    ]);
    expect(thumbnail).toMatch(/\{slim \? \(\s*<g data-mounting-fixture="magnets-and-bracket"[\s\S]+?\) : \(\s*<g data-mounting-fixture="upper-rail"/);
    expect(thumbnail).toMatch(
      /<path d="M171 92h-24m7-7-7 7 7 7" \/>\s*<g stroke-width="1\.25">\s*<path d="M194 43 232 34v112l-38 8Z"[^>]+>\s*<path d="M194 43l-3-2 38-9 3 2M191 41v111l3 2" \/>\s*<path d="m198 47 30-7v102l-30 7Z"[^>]+>\s*<\/g>/,
    );
    expect(cs["manual.videoDeluxeTitle"]).toBe("Montážní video BASIC/DELUXE");
    expect(en["manual.videoDeluxeTitle"]).toBe("Installation video BASIC/DELUXE");
  });

  test("manual links retain their public PDF routes and revalidate cached copies", async () => {
    const [manuals, headerSource] = await Promise.all([
      Bun.file("src/components/sections/Manuals.astro").text(),
      Bun.file("public/_headers").text(),
    ]);
    const headers = headerSource.replaceAll("\r\n", "\n");
    const sharedRule = headers.indexOf("/downloads/*\n");
    expect(sharedRule).toBeGreaterThanOrEqual(0);
    for (const [locale, page] of [["CZ", "src/pages/manual.astro"], ["EN", "src/pages/en/manual.astro"]]) {
      const route = `/downloads/Manual_${locale}_AnewStyle_Basic_Deluxe.pdf`;
      expect(await Bun.file(`public${route}`).slice(0, 5).text()).toBe("%PDF-");
      expect(manuals).toContain(`href: "${route}"`);
      expect(await Bun.file(page).text()).toContain(`"${route}"`);
      const routeStart = headers.indexOf(`${route}\n`);
      expect(routeStart).toBeGreaterThan(sharedRule);
      const rule = headers.slice(routeStart).split("\n\n", 1)[0];
      expect(rule).toContain("! Cache-Control\n  Cache-Control: public, max-age=0, must-revalidate");
    }
  });

  test("uses shared section spacing and alternating brand surfaces on the homepage", async () => {
    const files = [
      ["src/components/sections/HomeShowcase.astro", "home-section-y home-section-divider relative isolate overflow-hidden bg-ink"],
      ["src/components/sections/MaterialOverview.astro", "home-section-y home-section-divider bg-ink-800"],
      ["src/components/sections/Features.astro", "home-section-y home-section-divider bg-ink"],
      ["src/components/sections/HomeEquipmentComparison.astro", "home-section-y home-section-divider bg-ink-800"],
      ["src/components/sections/HomeDayNight.astro", "home-section-y home-section-divider bg-ink"],
      ["src/components/sections/Contact.astro", "home-section-y home-section-divider bg-ink-800"],
    ] as const;

    for (const [path, classes] of files) {
      expect(await Bun.file(path).text()).toContain(classes);
    }

    const styles = await Bun.file("src/styles/global.css").text();
    expect(styles).toContain("@utility home-section-y {");
    expect(styles).toContain("padding-block: 5rem;");
    expect(styles).toContain("padding-block: 7.5rem;");
    // Sections have no top border and no gold line; only the alternating surfaces separate them.
    expect(styles).not.toContain(".home-section-divider::before");
    const divider = styles.slice(styles.indexOf("@utility home-section-divider {"));
    expect(divider.slice(0, divider.indexOf("}"))).not.toContain("border");

    const cs = await Bun.file("src/i18n/cs.json").json();
    const en = await Bun.file("src/i18n/en.json").json();
    const chapterKeys = [
      "home.chapterLight",
      "home.chapterTechnology",
      "home.chapterFeatures",
      "home.chapterComparison",
      "home.chapterDayNight",
      "home.chapterContact",
    ];
    for (const key of chapterKeys) {
      expect(cs[key]).not.toMatch(/^\d+\s*·/);
      expect(en[key]).not.toMatch(/^\d+\s*·/);
    }
    expect(cs["home.chapterLight"]).toBe("Rozsviť mě");
    expect(en["home.chapterLight"]).toBe("Light it up");
    expect(await Bun.file("src/components/sections/HomeEquipmentComparison.astro").text()).toContain("home-section-divider bg-ink-800");
    expect(await Bun.file("src/components/sections/Contact.astro").text()).toContain("sm:bg-ink-850");
  });
});

describe("panel landing visual rhythm", () => {
  test("stone and mineral branches share the alternating surface and divider treatment", async () => {
    const landing = await Bun.file("src/components/pages/PanelLanding.astro").text();
    const products = await Bun.file("src/components/sections/Products.astro").text();
    const priceList = await Bun.file("src/components/sections/PriceList.astro").text();

    expect(landing).toContain('id="panel-material" aria-labelledby="panel-material-title" class="home-section-y home-section-divider bg-ink"');
    expect(products).toContain('class="home-section-y home-section-divider overflow-x-clip bg-ink-800"');
    expect(priceList).toContain('class="pricing home-section-y home-section-divider bg-ink"');
  });

  test("fits the overview and six centered facts beside each other on desktop", async () => {
    const landing = await Bun.file("src/components/pages/PanelLanding.astro").text();

    expect(landing).toContain('<SectionHeader id="panel-material-title"');
    expect(landing).toMatch(/container-page flex flex-col items-center gap-7 lg:grid lg:grid-cols-\[minmax\(0,2fr\)_minmax\(0,3fr\)\]/);
    expect(landing).toMatch(/<figure[^>]+md:grid-cols-2[^>]+lg:grid-cols-1/);
    expect(landing).toContain("object-contain lg:max-h-[clamp(7rem,calc(100svh-29rem),12rem)]");
    expect(landing).toContain('class="grid w-full max-w-5xl gap-3 sm:grid-cols-2 lg:gap-2.5');
    expect(landing.match(/<dt class="text-center /g)).toHaveLength(6);
    expect(landing.match(/<dd class="mt-2 text-center /g)).toHaveLength(6);
  });
});

describe("feature disclosures", () => {
  test("uses native expandable cards on the shared home page and preserves anchor targets", async () => {
    const component = await Bun.file("src/components/sections/Features.astro").text();

    expect(component).toContain("features.map((feature)");
    expect(component).toContain('<details class="group/feature">');
    expect(component).toContain('<h3 class="min-w-0 flex-1 text-sm leading-snug font-black tracking-[0.06em] uppercase">');
    expect(component).toMatch(/<summary[^>]*cursor-pointer[^>]*p-4[^>]*>/);
    expect(component).not.toContain("<details open=");
    expect(component).not.toContain("feature-color-palette");
    const palette = await Bun.file("src/components/palette/Palette.astro").text();
    expect(palette).toContain('<ul class="flex h-12 items-center gap-3"');
    expect(component).toContain("feature-disclosure-indicator");
    expect(component).toContain(".feature-summary::after");
    expect(component).toContain("inset: 0;");
    expect(component).toContain(".feature-disclosure-indicator::before");
    expect(component).toContain("rotate: 225deg");
    expect(component).toContain('if (!feature?.matches("li[id]")) return;');
    expect(component).toContain("border-line-strong bg-ink-900");
    expect(component).toContain("border-gold/70 bg-gold/10");
    expect(component).toContain("openAnchoredFeature();");
    expect(component).toContain("window.addEventListener(\"hashchange\", openAnchoredFeature)");
  });
});

describe("FAQ", () => {
  test("places homepage questions in the wider right column and retains the native accordion", async () => {
    const faq = await Bun.file("src/components/sections/Faq.astro").text();

    expect(faq).toContain('lg:grid-cols-[minmax(0,1fr)_minmax(0,1.618fr)]');
    expect(faq).toContain('layout={standalone ? "center" : "left"}');
    expect(faq).toContain('name="faq"');
    expect(faq).not.toContain("open={index === 0}");
    expect(faq).toContain('standalone ? "section-y bg-ink faq-standalone" : "home-section-y home-section-divider bg-ink"');
  });

  test("every question has an answer in both languages", () => {
    for (const lang of ["cs", "en"] as const) {
      for (const item of faqItems(lang)) {
        expect(item.question.trim().length).toBeGreaterThan(0);
        expect(item.answer.trim().length).toBeGreaterThan(0);
        expect(item.mineralAnswer.trim().length).toBeGreaterThan(0);
      }
    }
  });

  test("an empty mineral answer (as the CMS saves it) falls back to the shared answer", () => {
    const [item] = faqItems("cs", [
      { question: { cs: "Q", en: "Q" }, answer: { cs: "Sdílená", en: "Shared" }, answerMineral: { cs: "  ", en: "" } },
    ]);
    expect(item.mineralAnswer).toBe("Sdílená");
    expect(item.hideInMineral).toBe(false);
  });

  test("a mineral answer replaces the shared one only in the mineral view", () => {
    const [item] = faqItems("en", [
      { question: { cs: "Q", en: "Q" }, answer: { cs: "A", en: "Stone" }, answerMineral: { cs: "M", en: "Mineral" }, hideInMineral: true },
    ]);
    expect(item.answer).toBe("Stone");
    expect(item.mineralAnswer).toBe("Mineral");
    expect(item.hideInMineral).toBe(true);
  });
});

describe("i18n", () => {
  test("cs.json and en.json have the same keys and no empty strings", async () => {
    const cs = await Bun.file("src/i18n/cs.json").json();
    const en = await Bun.file("src/i18n/en.json").json();
    expect(Object.keys(en).sort()).toEqual(Object.keys(cs).sort());
    for (const [lang, strings] of Object.entries({ cs, en }) as [string, Record<string, string>][]) {
      // Feature descriptions are split into parts (text, **bold**, text); word
      // order can leave one part empty, as long as the sentence has text.
      const sentenceHasText = (key: string) => {
        const stem = key.replace(/Desc\d+$/, "Desc");
        return Object.entries(strings).some(([k, v]) => k.startsWith(stem) && v.trim());
      };
      const empty = Object.entries(strings).filter(
        ([key, value]) => !value.trim() && !(/Desc\d+$/.test(key) && sentenceHasText(key)),
      );
      expect(empty.map(([key]) => `${lang}:${key}`)).toEqual([]);
    }
  });

  test("hero sends home visitors to the showcase and panel visitors to the panel overview", async () => {
    const cs = await Bun.file("src/i18n/cs.json").json();
    const en = await Bun.file("src/i18n/en.json").json();
    const header = await Bun.file("src/components/header/Header.astro").text();
    expect(header).toContain('href={home ? "#about" : "#panel-material"}');
    expect(header).toContain('t(home ? "home.chapterLight" : "header.btnMore")');
    expect(cs["home.chapterLight"]).toBe("Rozsviť mě");
    expect(en["home.chapterLight"]).toBe("Light it up");
    expect(cs["header.btnMore"]).toBe("Chci vědět víc");
    expect(en["header.btnMore"]).toBe("Learn more");
    expect(header).toContain('"text-[clamp(2.25rem,11.5vw,4.5rem)] sm:text-7xl lg:text-[7.5rem]"');
    expect(header).toContain('"hero-title__label--home": home');
    expect(header).toContain('class="w-64 justify-center max-md:hidden!"');
    expect(header).toContain('home ? "left-1/2 -translate-x-1/2" : "left-5 md:left-10"');
    const sectionHeader = await Bun.file("src/components/ui/SectionHeader.astro").text();
    expect(sectionHeader).toContain('layout = "center"');
    expect(sectionHeader).toContain("sectionClasses(layout, className)");
    const { sectionClasses } = await import("@anew/ui/section-classes");
    expect(sectionClasses("center")).toContain("mx-auto flex max-w-3xl flex-col items-center gap-5 text-center");
    const priceList = await Bun.file("src/components/sections/PriceList.astro").text();
    expect(priceList).toContain('class="reveal flex flex-col items-center gap-3 text-center short:gap-2 lg:items-start lg:text-left"');
    const panelLanding = await Bun.file("src/components/pages/PanelLanding.astro").text();
    expect(panelLanding).toContain('<SectionHeader id="panel-material-title"');
    const effects = await Bun.file("src/styles/effects.css").text();
    expect(effects).toContain(".hero-title__label {");
    expect(effects).toContain(".hero-title__label--home {");
    expect(effects).toContain("width: max-content");
    expect(effects).toContain("white-space: nowrap");
    expect(effects).toContain("color-mix(in srgb, var(--color-fg) 55%, transparent)");
    expect(effects).toContain("0 0 0.34em rgb(36 32 26 / 0.42)");
  });

  test("persistent panel navigation offers home, stone, and mineral destinations", async () => {
    const component = await Bun.file("src/components/nav/PanelNavSwitch.astro").text();
    const nav = await Bun.file("src/components/nav/Nav.astro").text();
    const cs = await Bun.file("src/i18n/cs.json").json();
    const en = await Bun.file("src/i18n/en.json").json();

    expect(component).toContain('href: homePath, label: t("nav.allPanels"), active: isHomePage');
    expect(component).toContain('getPanelPagePath("stone", lang)');
    expect(component).toContain('getPanelPagePath("mineral", lang)');
    expect(component).toContain('aria-current={active ? "page" : undefined}');
    expect(nav).toContain('<PanelNavSwitch lang={lang} panelCategory={panelCategory} isHomePage={isHomePage} />');
    expect(nav).toContain('variant="panel"');
    expect(cs["nav.panels"]).toBe("Svítící panely");
    expect(en["nav.panels"]).toBe("Illuminated panels");
    expect(cs["nav.info"]).toBe("Informace");
    expect(en["nav.info"]).toBe("Information");
  });

  test("brand tagline is present in the desktop navigation on every page type", async () => {
    const nav = await Bun.file("src/components/nav/Nav.astro").text();

    expect(nav).toContain('{t("header.title")}');
    expect(nav).toContain('class="hidden text-[0.625rem] tracking-[0.18em] text-fg-muted uppercase sm:block xl:hidden 2xl:block"');
    expect(nav).not.toContain("!panelCategory &&");
  });

  test("desktop and mobile navigation order the panel, information, prices and contact items", async () => {
    const nav = await Bun.file("src/components/nav/Nav.astro").text();
    const menus = [
      nav.match(/<ul class="hidden items-center gap-3 min-\[1200px\]:flex 2xl:gap-8">([\s\S]*?)<\/ul>/)?.[1],
      nav.match(/<ul class="flex flex-col">([\s\S]*?)<\/ul>/)?.[1],
    ];

    for (const menu of menus) {
      expect(menu).toBeDefined();
      const positions = [
        menu!.indexOf("<PanelNavSwitch"),
        menu!.indexOf("<InfoNavItem"),
        menu!.indexOf("<NavItem {...galleryLink"),
        menu!.indexOf("<PriceNavItem"),
        menu!.indexOf("<NavItem {...contactLink"),
      ];
      expect(positions.every((position, index) => position >= 0 && (index === 0 || positions[index - 1]! < position))).toBe(true);
    }
  });

  test("panel hero places a gold home icon under video controls and matches CTA sizes", async () => {
    const cs = await Bun.file("src/i18n/cs.json").json();
    const en = await Bun.file("src/i18n/en.json").json();
    const header = await Bun.file("src/components/header/Header.astro").text();
    const nav = await Bun.file("src/components/nav/Nav.astro").text();

    expect(cs["nav.home"]).toBe("Domů");
    expect(en["nav.home"]).toBe("Home");
    expect(header).toContain('{!home && panelCategory && (');
    expect(header).toContain('{(home || panelCategory) && (');
    expect(header).toContain('const headerModelPath = panelCategory === "mineral"');
    expect(header).toContain(': STONE_AR_MODEL_PATH;');
    expect(header).toMatch(/size="sm"\s+id="headerArButton"/);
    expect(header).toContain('<Icon name="home" class="size-5" />');
    expect(header).toContain('aria-label={t("nav.home")}');
    expect(header).toContain('class="hero-home-link absolute z-10 grid size-11');
    expect(header).not.toContain('id="headerMoreButton"');
    expect(header).toMatch(/<Button\s+variant="outline"\s+size="sm"\s+id="headerArButton"[\s\S]*?class="w-64/);
    expect(nav).not.toContain('<Icon name="home"');
    const effects = await Bun.file("src/styles/effects.css").text();
    expect(effects).toContain(".hero-home-link {");
    expect(effects).toContain("inset-block-start: calc(var(--nav-height) + 1.5rem + 3.25rem)");
    expect(nav).toContain('const contactLink = {');
  });

  test("FAQ appears after day/night on home and has dedicated localized pages", async () => {
    const nav = await Bun.file("src/components/nav/Nav.astro").text();
    const home = await Bun.file("src/components/pages/HomeLanding.astro").text();
    const panelLanding = await Bun.file("src/components/pages/PanelLanding.astro").text();
    const faqPage = await Bun.file("src/pages/faq.astro").text();
    const enFaqPage = await Bun.file("src/pages/en/faq.astro").text();
    const schema = await Bun.file("src/lib/structured-data.ts").text();

    expect(nav).not.toContain('text: t("nav.dayNight")');
    const infoNav = await Bun.file("src/components/nav/InfoNavItem.astro").text();
    expect(infoNav).toContain('{ href: `${basePath}/#faq`, label: t("nav.faq") }');
    expect(infoNav).not.toContain('{ href: `${basePath}/faq/`, label: t("nav.faq") }');
    expect(home).toContain('import Faq from "../sections/Faq.astro";');
    expect(home.indexOf("<HomeDayNight lang={lang} />")).toBeLessThan(home.indexOf('<Faq id="faq" lang={lang} />'));
    expect(home.indexOf('<Faq id="faq" lang={lang} />')).toBeLessThan(home.indexOf('<Contact id="contact"'));
    expect(panelLanding).toContain("/faq/");
    expect(faqPage).toContain('<Faq id="faq" lang={lang} standalone />');
    expect(enFaqPage).toContain('<Faq id="faq" lang={lang} standalone />');
    expect(faqPage).toContain('t("meta.titleFaq")');
    expect(enFaqPage).toContain('t("meta.titleFaq")');
    expect(schema).toContain('export function faqPageStructuredData');
  });

  test("comparison table shows concise linked thickness values in both languages", async () => {
    const cs = await Bun.file("src/i18n/cs.json").json();
    const en = await Bun.file("src/i18n/en.json").json();
    const comparison = await Bun.file("src/components/sections/HomeEquipmentComparison.astro").text();

    expect([cs["price.feature1Short"], cs["price.feature1MineralShort"], cs["price.feature2Short"], cs["price.feature2MineralShort"]]).toEqual(["16 mm", "20 mm", "34 mm", "38 mm"]);
    expect([en["price.feature1Short"], en["price.feature1MineralShort"], en["price.feature2Short"], en["price.feature2MineralShort"]]).toEqual(["16 mm", "20 mm", "34 mm", "38 mm"]);
    expect(comparison).toContain("thicknessValueLabel(key, \"stone\")");
    expect(comparison).toContain("thicknessValueLabel(key, \"mineral\")");
    expect(comparison).toContain("aria-label={featureLabel(key, \"stone\")}");
    expect(comparison).toContain("aria-label={featureLabel(key, \"mineral\")}");
    expect(comparison).toContain("border border-line-strong text-left");
    expect(comparison).toContain("border-t border-line-strong bg-ink-850");
    expect(comparison).toContain("odd:bg-ink-850/50 hover:bg-ink-900");
  });

  test("contact form choices are custom selects and the submit action has clear states", async () => {
    const contact = await Bun.file("src/components/sections/Contact.astro").text();
    const effects = await Bun.file("src/styles/effects.css").text();

    // Panel type, size and version: three selects sharing one control style.
    expect(contact.match(/class="select-field__control"/g)?.length).toBe(3);
    expect(contact.match(/<span class="select-field(?: select-field--panel)?">/g)?.length).toBe(3);
    // Each control keeps visible focus, hover and invalid states (high contrast).
    const control = effects.slice(effects.indexOf(".select-field__control {"));
    expect(control).toContain("&:hover");
    expect(control).toContain("&:focus-visible");
    expect(control).toContain("&:user-invalid");
    // Selects match the text inputs (min-h-13 = 3.25rem) at every width, not only from `sm` up.
    const controlRule = control.slice(0, control.indexOf("&:hover"));
    expect(controlRule).toContain("min-block-size: 3.25rem;");
    expect(controlRule).not.toContain("2.75rem;\n    padding-inline: 0.75rem");
    expect(contact).toContain("min-h-13 w-full min-w-0 border border-field");
    // Submit sits under the whole form, full width and taller than a regular button.
    expect(contact).toContain('class="contact-form__submit w-full min-h-15');
    expect(contact.indexOf("contact-form__submit")).toBeGreaterThan(contact.indexOf('name="message"'));
  });

  test("contact form order: email, full name, optional phone, category, size, version and optional message", async () => {
    const contact = await Bun.file("src/components/sections/Contact.astro").text();
    const at = (needle: string) => {
      const index = contact.indexOf(needle);
      expect(index).toBeGreaterThan(-1);
      return index;
    };

    const order = [
      'name="email"',
      'name="fullname"',
      'name="phone"',
      'name="panel_category_choice"',
      'name="size"',
      'name="version"',
      'name="message"',
    ].map(at);
    expect(order).toEqual([...order].sort((a, b) => a - b));

    // Two labelled groups (contact details, panel) with generous gaps; the category select spans the row.
    expect(contact.match(/<fieldset class="contact-form__group min-w-0">/g)).toHaveLength(2);
    expect(contact).toContain('{t("contact.formContactLegend")}');
    expect(contact).toContain('{t("contact.formPanelLegend")}');
    expect(contact.match(/grid gap-x-5 gap-y-6 sm:grid-cols-2/g)).toHaveLength(2);
    expect(contact).toContain('<label class:list={[labelClass, "sm:col-span-full"]}>');
    expect(contact).toContain('class="contact-form flex min-w-0 flex-col gap-10');
    // The message label is visible and is the accessible name (no differing aria-label).
    expect(contact).toContain('rows="5"');
    expect(contact).toMatch(/<label class=\{labelClass\}>\s*<span class=\{legendClass\}>\{t\("contact\.formMessage"\)\}<\/span>\s*<textarea/);
    expect(contact).not.toContain("aria-label={t(\"contact.formMessage\")}");
    expect(contact).toContain("mt-3 min-h-36 resize-y py-3");
    // "Zatím nevím" is the empty first value of size and version, so nothing is required.
    expect(contact).toContain('<option value="" selected>');
    expect(contact).toContain('["", "SLIM", "BASIC", "DELUXE"]');
  });

  test("full name field autofills and is sent to the API as `name`", async () => {
    const contact = await Bun.file("src/components/sections/Contact.astro").text();
    const cs = JSON.parse(await Bun.file("src/i18n/cs.json").text());
    const en = JSON.parse(await Bun.file("src/i18n/en.json").text());

    expect(contact).toContain('autocomplete="name"');
    expect(contact).toContain('id="contact-fullname"');
    // The API contract (parseContactSubmission) still reads `name`.
    expect(contact).toContain("payload.name = payload.fullname;");
    expect(contact).toContain("delete payload.fullname;");
    expect(cs["contact.formName"]).toBe("Jméno a příjmení");
    expect(cs["contact.formNamePlaceholder"]).toBe("Vaše celé jméno");
    expect(en["contact.formName"]).toBe("Full name");
  });

  test("contact options use material thumbnails for category and proportionate icons for size", async () => {
    const contact = await Bun.file("src/components/sections/Contact.astro").text();

    expect(contact).toContain('class="option-thumb"');
    for (const suffix of ["", "-art-stone"]) {
      const file = Bun.file(`public/images/priceList/thumb/xxxl${suffix}.webp`);
      expect(await file.exists()).toBe(true);
      expect(file.size).toBeLessThan(6_000);
    }

    expect(contact).toContain("const PANEL_HEIGHT = 2400;");
    for (const [label, width] of [["L", 400], ["XL", 600], ["XXL", 800], ["XXXL", 1200]]) {
      expect(contact).toContain(`{ label: "${label}", width: ${width} }`);
    }
    expect(contact).toContain('class="option-size-icon"');
    expect(contact).toContain('aspect-ratio: ${width} / ${PANEL_HEIGHT}');
    expect(contact).not.toContain("data-size-thumbnail");
  });

  test("contact section moves its heading closer to the header when opened by an inquiry link", async () => {
    const contact = await Bun.file("src/components/sections/Contact.astro").text();
    const styles = await Bun.file("src/styles/global.css").text();

    expect(contact).toContain('class="contact-section home-section-y home-section-divider bg-ink-800"');
    expect(styles).toContain("main > section[id]:not(#panel-material):not(.pricing):target {");
    expect(styles).toContain("padding-block-start: 1rem;");
  });

  test("showroom keeps its phone while panel branch showroom CTA links to e-mail", async () => {
    const contactSection = await Bun.file("src/components/sections/Contact.astro").text();
    const priceList = await Bun.file("src/components/sections/PriceList.astro").text();

    expect(contactSection).toContain('href="tel:+420601221551"');
    expect(contactSection).toContain('<Icon name="phone" class="size-5" />');
    expect(priceList).toContain('href={`mailto:${contact.email}`}');
    expect(priceList).toContain("{contact.email} →");
    expect(priceList).not.toContain('href="tel:+420601221551"');
    expect(priceList).toContain('class="container-page grid grid-cols-1 gap-4');
    expect(priceList).toMatch(/href=\{`mailto:\$\{contact\.email\}`\}[^>]+max-w-full[^>]+whitespace-normal![^>]+wrap-anywhere/);
  });

  test("contact confirmation explains the tracked discount code terms", async () => {
    const cs = await Bun.file("src/i18n/cs.json").json();
    const en = await Bun.file("src/i18n/en.json").json();
    const contact = await Bun.file("src/components/sections/Contact.astro").text();

    expect(cs["contact.formSuccess"]).toContain("zaznamenali do evidence");
    expect(cs["contact.codeLabel"]).toContain("slevový kód");
    expect(cs["contact.codeEmailSent"]).toContain("odeslali");
    expect(cs["contact.thanksDesc"]).toContain("5 % pro SLIM a 7 % pro BASIC nebo DELUXE");
    expect(cs["contact.thanksDesc"]).toContain("180 dní od vystavení");
    expect(cs["contact.thanksDesc"]).toContain("individuální nabídky");

    expect(en["contact.formSuccess"]).toContain("recorded your discount code");
    expect(en["contact.codeLabel"]).toContain("discount code");
    expect(en["contact.codeEmailSent"]).toContain("sent the code");
    expect(en["contact.thanksDesc"]).toContain("5% for SLIM and 7% for BASIC or DELUXE");
    expect(en["contact.thanksDesc"]).toContain("180 days from issue");
    expect(en["contact.thanksDesc"]).toContain("custom quote");
    expect(contact).toContain('action="/api/contact"');
    expect(contact).toContain('id="contact-discount-code"');
    expect(contact).not.toContain("api.web3forms.com");
  });
});
