import { describe, expect, test } from "bun:test";
import { createSurfaceAssetHandler } from "../functions/3d/surfaces/[[asset]]";

const modelPath = "/3d/surfaces/stone-435810519ed5/l-deluxe-diffuse.glb";
const texturePath = "/3d/surfaces/stone-435810519ed5/preview-v1/decor-off.jpg";
const origin = "https://anewstyle.cz";

function memoryCache() {
  const entries = new Map<string, Response>();
  const cache = {
    match: async (request: Request) => entries.get(request.url)?.clone(),
    put: async (request: Request, response: Response) => {
      entries.set(request.url, response);
    },
  };
  return { entries, cache };
}

function assets(release = "2026-12-03T08:03:00.000Z") {
  return {
    fetch: async (request: Request | string) => {
      expect(new URL(typeof request === "string" ? request : request.url).pathname).toBe("/build.json");
      return Response.json({ builtAt: release });
    },
  };
}

function assetResponse(contentType = "model/gltf-binary", body = "demo") {
  return new Response(body, {
    headers: {
      "Cache-Control": "public, max-age=600",
      "Content-Type": contentType,
      "Content-Length": String(body.length),
      ETag: '"asset-hash"',
    },
  });
}

describe("public surface assets at the edge", () => {
  test("stores a full model with a longer edge TTL and preserves browser headers on hits", async () => {
    const { entries, cache } = memoryCache();
    const handle = createSurfaceAssetHandler(() => cache);
    const request = new Request(`${origin}${modelPath}?v=shop-halo-1`);
    const pending: Promise<unknown>[] = [];
    let staticFetches = 0;
    const ctx = {
      request,
      env: { ASSETS: assets() },
      next: async () => { staticFetches += 1; return assetResponse(); },
      waitUntil: (promise: Promise<unknown>) => { pending.push(promise); },
    };

    const first = await handle(ctx);
    expect(first.headers.get("X-Surface-Cache")).toBe("MISS");
    expect(await first.text()).toBe("demo");
    await Promise.all(pending);
    const [storedKey] = entries.keys();
    expect(new URL(storedKey).searchParams.get("v")).toBe("shop-halo-1");
    expect(entries.get(storedKey)?.headers.get("Cache-Control")).toBe("public, max-age=86400");

    const hit = await handle(ctx);
    expect(hit.headers.get("X-Surface-Cache")).toBe("HIT");
    expect(hit.headers.get("Cache-Control")).toBe("public, max-age=600");
    expect(hit.headers.get("X-Surface-Origin-Cache-Control")).toBeNull();
    expect(hit.headers.get("Content-Type")).toBe("model/gltf-binary");
    expect(hit.headers.get("Content-Length")).toBe("4");
    expect(hit.headers.get("ETag")).toBe('"asset-hash"');
    expect(await hit.text()).toBe("demo");
    expect(staticFetches).toBe(1);
  });

  test("caches a shared JPEG texture and isolates cached assets by deployment", async () => {
    const { cache } = memoryCache();
    const request = new Request(origin + texturePath);
    const pending: Promise<unknown>[] = [];
    const release = async (version: string, value: string) => {
      const handle = createSurfaceAssetHandler(() => cache);
      return handle({
        request,
        env: { ASSETS: assets(version) },
        next: async () => assetResponse("image/jpeg", value),
        waitUntil: (promise) => { pending.push(promise); },
      });
    };
    const old = await release("2026-12-03T08:03:00.000Z", "previous");
    expect(await old.text()).toBe("previous");
    await Promise.all(pending);
    const fresh = await release("2026-12-03T08:05:00.000Z", "updated");
    expect(fresh.headers.get("X-Surface-Cache")).toBe("MISS");
    expect(await fresh.text()).toBe("updated");
    await Promise.all(pending);
  });

  test("passes Range, HEAD, conditional, reload and unrecognized query requests through unchanged", async () => {
    const { entries, cache } = memoryCache();
    const handle = createSurfaceAssetHandler(() => cache);
    const reqs = [
      new Request(origin + modelPath, { headers: { Range: "bytes=0-1" } }),
      new Request(origin + modelPath, { method: "HEAD" }),
      new Request(origin + modelPath, { headers: { "If-None-Match": '"asset-hash"' } }),
      new Request(origin + modelPath, { headers: { "Cache-Control": "no-cache" } }),
      new Request(origin + modelPath + "?download=1"),
      new Request(origin + modelPath + "?v=shop-halo-1&extra=1"),
    ];
    for (const request of reqs) {
      const response = request.headers.has("Range")
        ? new Response("ab", { status: 206, headers: { "Content-Range": "bytes 0-1/4" } })
        : assetResponse();
      const returned = await handle({
        request,
        env: { ASSETS: { fetch: async () => { throw new Error("unexpected lookup"); } } },
        next: async () => response,
        waitUntil: () => { throw new Error("unexpected cache write"); },
      });
      expect(returned).toBe(response);
    }
    expect(entries.size).toBe(0);
  });

  test("never caches missing, wrong-MIME or content-encoded responses", async () => {
    const { entries, cache } = memoryCache();
    const handle = createSurfaceAssetHandler(() => cache);
    const encoded = assetResponse();
    encoded.headers.set("Content-Encoding", "gzip");
    encoded.headers.set("Vary", "Accept-Encoding");
    for (const response of [new Response("missing", { status: 404 }), assetResponse("text/html"), encoded]) {
      const returned = await handle({
        request: new Request(origin + modelPath),
        env: { ASSETS: assets() },
        next: async () => response,
        waitUntil: () => { throw new Error("unexpected cache write"); },
      });
      expect(returned).toBe(response);
    }
    expect(entries.size).toBe(0);
  });

  test("continues to serve assets when the edge cache is unavailable", async () => {
    const handle = createSurfaceAssetHandler(() => ({
      match: async () => { throw new Error("edge cache unavailable"); },
      put: async () => { throw new Error("unexpected write"); },
    }));
    const response = await handle({
      request: new Request(origin + modelPath),
      env: { ASSETS: assets() },
      next: async () => assetResponse(),
      waitUntil: () => { throw new Error("unexpected cache write"); },
    });
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("demo");
  });
});
