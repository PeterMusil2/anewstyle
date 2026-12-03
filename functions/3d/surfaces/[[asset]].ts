const surfaceAsset = /^\/3d\/surfaces\/(?:stone|mineral)-[a-f0-9]{12}\/(?:[a-z0-9-]+\.(?:glb|usdz)|preview-v1\/(?:[a-z0-9-]+\.glb|decor-(?:on|off)\.jpg))$/i;
const mimeTypes = {
  glb: "model/gltf-binary",
  usdz: "model/vnd.usdz+zip",
  jpg: "image/jpeg",
} as const;
const edgeTtl = 86400;
const savedCacheControl = "X-Surface-Origin-Cache-Control";

type SurfaceCache = Pick<Cache, "match" | "put">;
interface Context {
  request: Request;
  env: { ASSETS: { fetch: (request: Request | string) => Promise<Response> } };
  next: () => Promise<Response>;
  waitUntil: (promise: Promise<unknown>) => void;
}

function cachedResponse(response: Response, status: "HIT" | "MISS") {
  const headers = new Headers(response.headers);
  const original = headers.get(savedCacheControl);
  if (original) headers.set("Cache-Control", original);
  headers.delete(savedCacheControl);
  headers.set("X-Surface-Cache", status);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export function createSurfaceAssetHandler(
  getCache = () => (globalThis.caches as (CacheStorage & { default?: SurfaceCache }) | undefined)?.default,
) {
  // Pages Functions run with the static assets of their own deployment.
  // Store the successful marker rather than sharing a pending request between events.
  let deployment: string | undefined;

  return async (context: Context): Promise<Response> => {
    const { request } = context;
    const url = new URL(request.url);
    // The existing HALO revision is the only supported public query variant.
    const unknownQuery = !!url.search && (url.searchParams.size !== 1 || url.searchParams.get("v") !== "shop-halo-1");
    if (request.method !== "GET" || !surfaceAsset.test(url.pathname) ||
      unknownQuery ||
      ["Authorization", "Range", "If-Range", "If-Match", "If-None-Match", "If-Modified-Since", "If-Unmodified-Since"]
        .some((name) => request.headers.has(name)) ||
      /(?:no-cache|no-store|max-age=0)/i.test(request.headers.get("Cache-Control") ?? "") ||
      /no-cache/i.test(request.headers.get("Pragma") ?? "")) return context.next();

    const cache = getCache();
    if (!cache) return context.next();

    // The marker is produced by every site build and also works on Pages previews.
    let key: Request;
    try {
      if (!deployment) {
        const marker = await context.env.ASSETS.fetch(new URL("/build.json", url).href);
        const data = (marker.ok ? await marker.json() : {}) as { builtAt?: string };
        if (typeof data.builtAt !== "string" || !/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(data.builtAt)) {
          return context.next();
        }
        deployment = data.builtAt;
      }
      url.searchParams.set("__surface_deploy", deployment);
      key = new Request(url);
      const cached = await cache.match(key);
      if (cached) return cachedResponse(cached, "HIT");
    } catch {
      // Serving the static model takes precedence over a cache error.
      return context.next();
    }

    const response = await context.next();
    const extension = url.pathname.split(".").at(-1)?.toLowerCase() as keyof typeof mimeTypes;
    const contentType = response.headers.get("Content-Type")?.split(";")[0].trim();
    const cacheControl = response.headers.get("Cache-Control");
    const vary = response.headers.get("Vary");
    const encoding = response.headers.get("Content-Encoding");
    if (response.status !== 200 || contentType !== mimeTypes[extension] ||
      !cacheControl || !/\bpublic\b/i.test(cacheControl) || /\b(?:private|no-store|no-cache)\b/i.test(cacheControl) ||
      (encoding && encoding.toLowerCase() !== "identity") ||
      response.headers.has("Set-Cookie") || (vary && vary.toLowerCase() !== "accept-encoding")) return response;

    const headers = new Headers(response.headers);
    headers.set(savedCacheControl, cacheControl);
    headers.set("Cache-Control", `public, max-age=${edgeTtl}`);
    const store = async () => {
      try {
        await cache.put(key, new Response(response.clone().body, { headers }));
      } catch {
        // A failed insertion must not interrupt rendering.
      }
    };
    context.waitUntil(store());
    return cachedResponse(response, "MISS");
  };
}

export const onRequestGet = createSurfaceAssetHandler();
