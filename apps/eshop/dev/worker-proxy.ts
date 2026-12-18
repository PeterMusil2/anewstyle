import type { APIRoute } from "astro";

const workerOrigin = "http://127.0.0.1:8789";
const allowed = /^\/api\/(?:catalog|cart\/holds\/[a-z0-9-]{1,80}|checkout\/quote|orders\/(?:deposit|recover)|requests)\/?$/;

export const prerender = false;
export const ALL: APIRoute = async ({ request, url }) => {
  if (!allowed.test(url.pathname)) return new Response(null, { status: 404 });
  if (request.headers.has("origin") && request.headers.get("origin") !== url.origin) {
    return new Response(null, { status: 403 });
  }

  const headers = new Headers();
  for (const key of ["accept", "content-type", "x-cart-token", "idempotency-key"]) {
    const value = request.headers.get(key);
    if (value) headers.set(key, value);
  }

  try {
    const body = request.body ? await request.arrayBuffer() : undefined;
    const upstream = await fetch(new URL(url.pathname + url.search, workerOrigin), {
      method: request.method, headers, body, redirect: "manual", signal: AbortSignal.timeout(10_000),
    });
    const responseHeaders = new Headers(upstream.headers);
    for (const header of ["content-encoding", "content-length", "transfer-encoding", "connection"]) {
      responseHeaders.delete(header);
    }
    return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
  } catch {
    return Response.json({ error: { code: "local_worker_unavailable" } }, { status: 503 });
  }
};
