import { expect, test } from "bun:test";
import { runInNewContext } from "node:vm";

const script = await Bun.file("public/admin/repo-store.js").text();
const config = "backend:\n  repo: test/example\n  branch: main\nlocal_backend: true\n";

function repoStore(hostname: string, fetch: (url: string | URL, init?: RequestInit) => Promise<Response>) {
  const window = {} as {
    RepoStore: {
      commit: (files: { path: string; blob: Blob }[], message: string) => Promise<void>;
      fallbackUrl: (path: string) => Promise<string>;
    };
  };
  class BrowserUrl extends URL {
    static createObjectURL(blob: Blob) {
      expect(blob.type).toBe("image/avif");
      return "blob:local-thumbnail";
    }
  }
  class LocalFileReader {
    result = "data:image/avif;base64,YQ==";
    onload?: () => void;
    readAsDataURL() { this.onload?.(); }
  }
  runInNewContext(script, {
    document: { currentScript: { src: "https://example.test/admin/repo-store.js" } },
    location: { hostname },
    window,
    URL: BrowserUrl,
    Blob,
    FileReader: LocalFileReader,
    fetch,
    localStorage: { getItem: () => JSON.stringify({ token: "fake-test-token" }) },
  });
  return window.RepoStore;
}

test("decap-proxy receives workspace-relative writes and retains the public media URL", async () => {
  const calls: RequestInit[] = [];
  const store = repoStore("localhost", async (url, init) => {
    if (String(url).endsWith("config.yml")) return new Response(config);
    if (init) calls.push(init);
    return new Response("{}");
  });
  await store.commit([{ path: "/media/images/test-400.avif", blob: new Blob() }], "Test photo");
  const asset = JSON.parse(String(calls[1].body));
  expect(asset).toMatchObject({
    action: "persistMedia",
    params: { asset: { path: "apps/web/public/media/images/test-400.avif" }, options: { commitMessage: "Test photo [skip ci]" } },
  });
  expect(await store.fallbackUrl("/media/images/test-400.avif")).toBe("");
});

test("private gallery thumbnails use the authenticated Contents API and a browser blob URL", async () => {
  const downloads: { url: string; header: string | null }[] = [];
  const store = repoStore("example.test", async (url, init) => {
    if (String(url).endsWith("config.yml")) return new Response(config);
    downloads.push({ url: String(url), header: new Headers(init?.headers).get("Authorization") });
    return new Response(new Uint8Array([0, 1, 2]));
  });
  expect(await store.fallbackUrl("/media/images/test-400.avif")).toBe("blob:local-thumbnail");
  expect(await store.fallbackUrl("/media/images/test-400.avif")).toBe("blob:local-thumbnail");
  expect(downloads).toEqual([{
    url: "https://api.github.com/repos/test/example/contents/apps/web/public/media/images/test-400.avif?ref=main",
    header: "Bearer fake-test-token",
  }]);
});
