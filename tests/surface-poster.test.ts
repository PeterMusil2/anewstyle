import { expect, test } from "bun:test";

test("the loading photo shows the join only for a stacked set and follows its orientation", async () => {
  const markup = await Bun.file("src/components/product/SurfacePreview.astro").text();
  const client = await Bun.file("src/lib/surface-preview.ts").text();
  const css = await Bun.file("src/styles/effects.css").text();
  expect(markup).toContain("data-stacked={stacked || undefined}");
  expect(client).toMatch(/poster\.dataset\.split = sizes\.querySelector\("input\[data-stacked\]:checked"\)\s*\? \(landscape \? "vertical" : "horizontal"\) : ""/);
  for (const axis of ["horizontal", "vertical"]) {
    expect(css).toContain(`.surface-preview__poster[data-split="${axis}"]::after`);
  }
});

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
