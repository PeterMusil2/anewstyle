import { expect, test } from "bun:test";
import manualVideos from "@anew/content/manual-videos.json";
import { getCaptionedManualVideo, getManualYouTubeVideo, manualCaptionPath, renderManualCaptions } from "../src/lib/manual-captions";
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
  for (const url of [manualVideos.deluxeYoutubeUrl, manualVideos.slimYoutubeUrl, manualVideos.deluxeYoutubeUrlEn, manualVideos.slimYoutubeUrlEn]) {
    if (url.trim()) expect(getYouTubeVideo(url)).not.toBeNull();
  }
  const source = await Bun.file("src/components/sections/Manuals.astro").text();
  expect(source).toContain("getManualYouTubeVideo(kind, lang)");
  expect(source).toContain("href={v.watchUrl}");
});

test("manuals can direct English viewers to a different YouTube upload per video", () => {
  const links = {
    deluxeYoutubeUrl: manualVideos.deluxeYoutubeUrl,
    deluxeYoutubeUrlEn: "https://youtu.be/AbCdE1234_-",
    slimYoutubeUrl: manualVideos.slimYoutubeUrl,
    slimYoutubeUrlEn: "",
  };
  expect(getManualYouTubeVideo("deluxe", "cs", links)?.id).toBe("LNqzOWaAFGY");
  const english = getManualYouTubeVideo("deluxe", "en", links);
  expect(english?.id).toBe("AbCdE1234_-");
  expect(getCaptionedManualVideo("deluxe", english?.id)).toBeNull();
  expect(getManualYouTubeVideo("slim", "en", links)?.id).toBe("lO5PBh_ZTyA");
  expect(getManualYouTubeVideo("slim", "en", { ...links, slimYoutubeUrlEn: "invalid" })?.id).toBe("lO5PBh_ZTyA");
  expect(getManualYouTubeVideo("slim", "en", { ...links, slimYoutubeUrl: "", slimYoutubeUrlEn: links.deluxeYoutubeUrlEn })?.id).toBe("AbCdE1234_-");
});

test("the captioned BASIC/DELUXE copy belongs to the configured YouTube clip", () => {
  const playback = getCaptionedManualVideo("deluxe");
  expect(playback?.source).toBe(manualVideos.deluxePlayback.source);
  expect(getCaptionedManualVideo("deluxe", "lO5PBh_ZTyA")).toBeNull();
  expect(getCaptionedManualVideo("deluxe", "LNqzOWaAFGY", { ...manualVideos.deluxePlayback, source: "/videos/../bad.mp4" })).toBeNull();
  expect(playback?.captions.every((cue, index, list) => index === 0 || cue.start >= list[index - 1].end)).toBe(true);
  const cs = renderManualCaptions(playback!.captions, "cs");
  const en = renderManualCaptions(playback!.captions, "en");
  expect(cs).toStartWith("WEBVTT\n\n00:00:03.000 --> 00:00:05.600 line:17% position:2.5%,line-left size:26% align:start\nPřipravte");
  expect(cs).toContain("00:00:05.600 --> 00:00:07.000 line:17% position:2.5%,line-left size:26% align:start\nVyznačte\na vyvrtejte\notvory.");
  expect(cs).toContain("00:00:08.000 --> 00:00:16.000");
  expect(cs).toContain("00:00:18.000 --> 00:00:21.000");
  expect(cs).toContain("00:00:21.000 --> 00:00:23.000");
  expect(cs).toContain("Napájecí\nkabel\nzasuňte za\nzadní rám.");
  expect(en).toContain("Secure the\nmounting\nrail.");
  for (const lang of ["cs", "en"] as const) {
    expect(renderManualCaptions(playback!.captions, lang, true)).toStartWith("WEBVTT\n\n00:00:03.000 -->");
  }
});

test("the SLIM track uses its own video and follows the six approved time windows", () => {
  const playback = getCaptionedManualVideo("slim");
  expect(playback?.source).toBe(manualVideos.slimPlayback.source);
  expect(getCaptionedManualVideo("slim", "LNqzOWaAFGY")).toBeNull();
  expect(playback?.captions.map(({ start, end }) => [start, end])).toEqual([
    [2, 7], [7, 12], [13, 25], [26, 44], [45, 67], [68, 82],
  ]);
  expect(manualCaptionPath("slim", "cs", true)).toBe("/manual-captions/slim-cs-typing.vtt");
  expect(manualCaptionPath("slim", "en")).toBe("/manual-captions/slim-en.vtt");
  expect(manualCaptionPath("deluxe", "cs", true)).toBe("/manual-captions/cs-typing.vtt");
  expect(renderManualCaptions(playback!.captions, "cs")).toContain("Připravte\nsi konzolu\na přídržné\nmagnety.");
  expect(renderManualCaptions(playback!.captions, "en")).toContain("Get the\nbracket and\nretaining\nmagnets.");
  for (const lang of ["cs", "en"] as const) {
    expect(renderManualCaptions(playback!.captions, lang, true)).toStartWith("WEBVTT\n\n00:00:02.000 -->");
    for (const { text } of playback!.captions) expect(text[lang].trim()).not.toBe("");
  }
});

test("manual cue data is formatted as text with millisecond timestamps", () => {
  const track = renderManualCaptions([
    { start: 1.25, end: 2.5, text: { cs: "Rám <A> & držák\n\n1", en: "Frame" } },
  ], "cs");
  expect(track).toStartWith("WEBVTT\n\n00:00:01.250 --> 00:00:02.500");
  expect(track).toContain("Rám &lt;A&gt; &amp; držák\n1");
});

test("typewriting reveals whole characters in consecutive cues before holding the finished instruction", () => {
  const track = renderManualCaptions([
    { start: 21, end: 23, text: { cs: "a\u0301 &\nB", en: "A &\nB" } },
  ], "cs", true);
  const cues = track.trimEnd().split("\n\n").slice(1);
  expect(cues).toHaveLength(3);
  expect(cues[0]).toMatch(/^00:00:21\.000 --> 00:00:21\.333 .*\na\u0301$/);
  expect(cues[1]).toMatch(/^00:00:21\.333 --> 00:00:21\.667 .*\na\u0301 &amp;$/);
  expect(cues[2]).toMatch(/^00:00:21\.667 --> 00:00:23\.000 .*\na\u0301 &amp;\nB$/);
});
