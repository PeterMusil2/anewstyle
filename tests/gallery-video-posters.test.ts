import { expect, test } from "bun:test";
import { getGalleryItems } from "../src/lib/gallery";

test("gallery videos offer responsive posters without changing the playback URL", () => {
  const videos = getGalleryItems().filter(({ type }) => type === "video");
  expect(videos.length).toBeGreaterThan(0);

  for (const { tile, full } of videos) {
    expect(tile.src).toMatch(/\/video\/upload\/c_limit,q_auto,w_800\/v1\/.+\.jpg$/);
    expect(tile.srcset?.split(", ")).toEqual([400, 640, 800].map((width) =>
      `${tile.src.replace("q_auto,w_800/", `q_auto,w_${width}/`)} ${width}w`,
    ));
    expect(tile.width / tile.height).toBe(16 / 9);
    expect(full).toBe(tile.src.replace("q_auto,w_800/", "q_auto,w_1280/").replace(/\.jpg$/, ".mp4"));
  }
});
