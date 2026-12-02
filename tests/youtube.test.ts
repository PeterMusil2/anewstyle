import { expect, test } from "bun:test";
import manualVideos from "../src/data/manual-videos.json";
import { getYouTubeVideo } from "../src/lib/youtube";

test("accepted YouTube links normalize to plain watch and privacy-enhanced embed URLs", () => {
  const id = "AbCdE1234_-";
  const expected = {
    id,
    watchUrl: `https://www.youtube.com/watch?v=${id}`,
    embedUrl: `https://www.youtube-nocookie.com/embed/${id}`,
  };
  for (const url of [
    ` https://www.youtube.com/watch?v=${id}&feature=shared `,
    `https://youtu.be/${id}?si=tracking`,
    `https://m.youtube.com/shorts/${id}`,
    `https://youtube.com/live/${id}`,
    expected.embedUrl,
  ]) {
    expect(getYouTubeVideo(url)).toEqual(expected);
  }
});

test("invalid and untrusted links never become YouTube playback URLs", () => {
  for (const url of [
    undefined,
    " ",
    "javascript:alert(1)",
    "http://www.youtube.com/watch?v=AbCdE1234_-",
    "https://www.youtube.com.evil.example/watch?v=AbCdE1234_-",
    "https://www.youtube.com@evil.example/watch?v=AbCdE1234_-",
    "https://user@www.youtube.com/watch?v=AbCdE1234_-",
    "https://youtu.be/AbCdE1234_-/extra",
    "https://www.youtube.com/watch?v=malformed!",
    "https://youtube.com/playlist?list=PLabcdefghijk",
  ]) {
    expect(getYouTubeVideo(url)).toBeNull();
  }
});

test("the standalone manuals use editable YouTube links", async () => {
  for (const url of Object.values(manualVideos)) {
    if (url.trim()) expect(getYouTubeVideo(url)).not.toBeNull();
  }
  const source = await Bun.file("src/components/sections/Manuals.astro").text();
  expect(source).toContain("links.deluxeYoutubeUrl");
  expect(source).toContain("links.slimYoutubeUrl");
  expect(source).toContain("href={v.watchUrl}");
});
