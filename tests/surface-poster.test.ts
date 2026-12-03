import { expect, test } from "bun:test";

test("the surface viewer reserves its stage and keeps the optional decor poster off the initial load", async () => {
  const [markup, css] = await Promise.all([
    Bun.file("src/components/product/SurfacePreview.astro").text(),
    Bun.file("src/styles/effects.css").text(),
  ]);
  expect(markup).toMatch(/<div class="surface-preview__stage">\s*<model-viewer\b/);
  expect(markup).toMatch(/<div[^>]*data-surface-poster hidden aria-hidden="true">\s*<img data-surface-poster-image alt="" width="\d+" height="\d+"/);
  const posterImage = markup.match(/<img data-surface-poster-image[^>]*>/)?.[0];
  expect(posterImage).toBeDefined();
  expect(posterImage).not.toMatch(/\s(?:src|srcset)=/);
  expect(css).toMatch(/\.surface-preview__stage \{\s*grid-area: viewer;/);
  expect(css).toMatch(/\.surface-preview__poster:not\(\[hidden\]\) \{\s*position: absolute;/);
  expect(css).toMatch(/\.surface-preview__poster img \{[^}]*object-fit: contain;/);
});
