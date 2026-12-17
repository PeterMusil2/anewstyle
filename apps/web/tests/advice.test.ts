import { illustrateAdvice } from "../src/lib/advice-illustrations";
import { expect, test } from "bun:test";
import { articles, articlePath, getMountingVideo, isAdvicePath } from "../src/lib/advice";
import { getSiteData } from "../src/lib/site-data";
import materialOverview from "@anew/content/material-overview.json";

test("homepage identifies 45 kg as the approximate weight of the XXXL stone SLIM panel", async () => {
  for (const lang of ["cs", "en"] as const) {
    const copy = materialOverview.stone.weightOverview[lang];
    expect(copy).toContain("SLIM");
    expect(copy).toContain("XXXL");
    expect(copy).toMatch(/(?:orientačně|approximately) \*\*45 kg\*\*/);
    expect(getSiteData(lang).materials.stone.weightOverview).toBe(copy);
  }
  const card = await Bun.file("src/components/sections/Features.astro").text();
  const cms = await Bun.file("public/admin/config.yml").text();
  expect(card).toContain("stone.weightOverview");
  expect(cms).toContain("name: weightOverview");
});

test("mounting video uses the editable description without assigning a material", async () => {
  const guide = getSiteData("cs").guides.find(({ slug }) => slug === "montaz-sviticiho-kamenneho-panelu");
  const page = await Bun.file("src/pages/[advice].astro").text();
  const cms = await Bun.file("public/admin/config.yml").text();
  expect(guide?.videoDescription).toBe("Ukázka montáže svítícího panelu Anew Style.");
  expect(page).toContain("description: article.videoDescription");
  expect(page).not.toContain("Ukázka instalace svítícího kamenného panelu");
  expect(cms).toContain("name: videoDescription");
});

test("the mounting article uses its local video until a valid YouTube link is supplied", async () => {
  const article = articles.find(({ slug }) => slug === "montaz-sviticiho-kamenneho-panelu")!;
  const fallback = getMountingVideo({ ...article, videoYoutubeUrl: undefined })!;
  expect(fallback.youtube).toBeNull();
  if (article.videoYoutubeUrl?.trim()) expect(getMountingVideo(article)?.youtube).not.toBeNull();
  expect(Bun.file(`public${fallback.thumbnail}`).size).toBeGreaterThan(0);
  expect(Bun.file(`public${fallback.source}`).size).toBeGreaterThan(0);
  expect(getMountingVideo({ ...article, videoYoutubeUrl: "not a URL" })).toEqual(fallback);

  const videoYoutubeUrl = "https://youtu.be/AbCdE1234_-";
  expect(getMountingVideo({ ...article, videoYoutubeUrl })).toEqual({
    ...fallback,
    youtube: {
      id: "AbCdE1234_-",
      watchUrl: "https://www.youtube.com/watch?v=AbCdE1234_-",
      embedUrl: "https://www.youtube-nocookie.com/embed/AbCdE1234_-",
    },
  });
  expect(getMountingVideo({ slug: "slim-basic-deluxe", videoYoutubeUrl })).toBeNull();

  const [page, cms] = await Promise.all([
    Bun.file("src/pages/[advice].astro").text(),
    Bun.file("public/admin/config.yml").text(),
  ]);
  expect(page).toContain("mountingVideo && !mountingVideo.youtube");
  expect(page).toContain('preload="none" poster={mountingVideo.thumbnail} src={mountingVideo.source}');
  expect(page).toContain("href={mountingVideo.youtube.watchUrl}");
  expect(page).toContain('t("manual.playOnYouTube")');
  expect(page).not.toContain("<iframe");
  expect(cms).toContain("name: videoYoutubeUrl");
});

test("the three Czech guides have independent routes and public editorial content", () => {
  expect(new Set(articles.map(({ slug }) => slug)).size).toBe(3);
  for (const article of articles) {
    expect(isAdvicePath(articlePath(article.slug))).toBe(true);
    expect(article.body).not.toMatch(/^## (?:Návrh interních odkazů|Poznámky pro publikaci|Ověřené zdroje)/m);
    expect(article.seoTitle).toMatch(/\| AnewStyle$/);
    expect(article.author).toBe("AnewStyle / OSM s.r.o.");
    expect(article.datePublished).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(article.dateModified).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(article.imageAlt.trim().length).toBeGreaterThan(20);
    expect(Bun.file("public" + article.image).size).toBeGreaterThan(0);
    expect(Bun.file("public" + article.cardImage).size).toBeGreaterThan(0);
  }
});

test("the published guides contain the approved technical facts and internal links", () => {
  const bySlug = Object.fromEntries(articles.map((article) => [article.slug, article]));
  const technology = bySlug["jak-funguje-svitici-panel"]!.body;
  const comparison = bySlug["slim-basic-deluxe"]!.body;
  const mounting = bySlug["montaz-sviticiho-kamenneho-panelu"]!.body;

  expect(technology).toContain("velikosti XL maximální spotřebu 84 W a u XXL 110 W");
  expect(technology).toContain("](/slim-basic-deluxe/)");
  expect(technology).toContain("](/montaz-sviticiho-kamenneho-panelu/)");

  for (const body of [comparison, mounting]) {
    expect(body).toContain("| L | 15 kg | 25 kg |");
    expect(body).toContain("| XL | 23 kg | 36 kg |");
    expect(body).toContain("| XXL | 30 kg | 47 kg |");
    expect(body).toContain("| XXXL | 45 kg | 72 kg |");
    expect(body).toContain("±5 %");
  }
  expect(comparison).toContain("](/jak-funguje-svitici-panel/)");
  expect(comparison).toContain("](/montaz-sviticiho-kamenneho-panelu/)");
  expect(mounting).toContain("](/jak-funguje-svitici-panel/)");
  expect(mounting).toContain("](/slim-basic-deluxe/)");
  expect(mounting).toContain("/images/poradna/montazni-sada-antracit.webp");
  expect(mounting).toContain("/images/poradna/anewstyle-montaz-slim.webp");
  expect(mounting).not.toContain("/images/poradna/AnewStyle_montazni_sada_SLIM_02_1200.webp");
  expect(mounting).not.toContain("/images/poradna/04_schema_montaze_SLIM_1200.webp");
  expect(technology).toContain("/images/poradna/03_princip_lite_PMMA_LGP_1200.webp");
});

test("article schema carries dates, publisher and complete video metadata", async () => {
  const page = await Bun.file("src/pages/[advice].astro").text();
  const layout = await Bun.file("src/layouts/Layout.astro").text();

  for (const key of ["datePublished", "dateModified", "publisher", "uploadDate", "duration", "transcript"]) {
    expect(page).toContain(key);
  }
  expect(page).toContain('duration: "PT25.76S"');
  expect(page).toContain('uploadDate: "2026-11-20T21:38:36+01:00"');
  expect(page).toContain("article.seoTitle");
  expect(page).toContain("article.imageAlt");
  expect(layout).toContain('<meta name="author" content={author} />');
});

test("agent data exposes the public guides from the same CMS source", () => {
  const site = getSiteData("cs");
  expect(site.guides).toHaveLength(3);
  expect(site.guides.find((guide) => guide.slug === "slim-basic-deluxe")?.bodyMarkdown).toContain("| XXXL | 45 kg | 72 kg |");
  expect(site.guides.every((guide) => guide.url.startsWith("https://anewstyle.cz/"))).toBe(true);
  for (const article of articles) {
    const guide = site.guides.find((item) => item.slug === article.slug);
    expect(guide?.bodyMarkdown).toBe(article.body);
    expect(guide?.image).toBe(`https://anewstyle.cz${article.image}`);
    expect(guide?.visuals[0]).toEqual({
      role: "hero",
      url: `https://anewstyle.cz${article.image}`,
      alt: article.imageAlt,
    });
    expect(guide?.visuals.every((visual) => visual.url.startsWith("https://anewstyle.cz/images/"))).toBe(true);
  }
  const mounting = site.guides.find((guide) => guide.slug === "montaz-sviticiho-kamenneho-panelu");
  expect(mounting?.visuals.map((visual) => visual.url)).toContain("https://anewstyle.cz/images/poradna/montazni-sada-antracit.webp");
  expect(mounting?.visuals.map((visual) => visual.url)).toContain("https://anewstyle.cz/images/poradna/anewstyle-montaz-slim.webp");
});

test("mounting kit keeps its component list in the figure caption", () => {
  const result = illustrateAdvice('<p><img src="/images/poradna/montazni-sada-antracit.webp" alt="Montážní sada"></p><ul><li>L profil</li></ul>');
  expect(result).toContain("<figcaption><ul><li>L profil</li></ul></figcaption>");
});
