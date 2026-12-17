import data from "@anew/content/manual-videos.json";
import type { Lang } from "../i18n/utils";
import { getYouTubeVideo } from "./youtube";

interface ManualCue {
  start: number;
  end: number;
  text: Record<Lang, string>;
}

interface ManualPlayback {
  youtubeId: string;
  source: string;
  captions: ManualCue[];
}

export const manualVideoKinds = ["deluxe", "slim"] as const;
type ManualVideoKind = (typeof manualVideoKinds)[number];

type ManualVideoLinks = Partial<Record<`${ManualVideoKind}YoutubeUrl` | `${ManualVideoKind}YoutubeUrlEn`, string>>;
const manuals: ManualVideoLinks & Partial<Record<`${ManualVideoKind}Playback`, ManualPlayback>> = data;

export function getManualYouTubeVideo(kind: ManualVideoKind, lang: Lang, links: ManualVideoLinks = manuals) {
  const localized = lang === "en" ? getYouTubeVideo(links[`${kind}YoutubeUrlEn`]) : null;
  return localized ?? getYouTubeVideo(links[`${kind}YoutubeUrl`]);
}

export function getCaptionedManualVideo(
  kind: ManualVideoKind,
  youtubeId = getManualYouTubeVideo(kind, "cs")?.id,
  playback = manuals[`${kind}Playback`],
) {
  if (!youtubeId || playback?.youtubeId !== youtubeId || !/^\/videos\/[\w-]+\.mp4$/.test(playback.source)) return null;
  if (!Array.isArray(playback.captions)) return null;
  const captions = playback.captions.filter(({ start, end, text }) =>
    Number.isFinite(start) && Number.isFinite(end) && start >= 0 && end > start && !!(text?.cs?.trim() || text?.en?.trim()),
  ).sort((a, b) => a.start - b.start);
  return captions.length ? { source: playback.source, captions } : null;
}

export const manualCaptionTrack = (kind: ManualVideoKind, lang: Lang, typewriter = false) =>
  `${kind === "slim" ? "slim-" : ""}${lang}${typewriter ? "-typing" : ""}`;

export const manualCaptionPath = (kind: ManualVideoKind, lang: Lang, typewriter = false) =>
  `/manual-captions/${manualCaptionTrack(kind, lang, typewriter)}.vtt`;

function vttTime(seconds: number) {
  const ms = Math.round(seconds * 1000);
  const whole = Math.floor(ms / 1000);
  const parts = [Math.floor(whole / 3600), Math.floor(whole / 60) % 60, whole % 60];
  return `${parts.map((part) => String(part).padStart(2, "0")).join(":")}.${String(ms % 1000).padStart(3, "0")}`;
}

function vttCue(start: number, end: number, label: string) {
  const escaped = label.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  // The left strip ends at 29% in the narrowest scene.
  return `${vttTime(start)} --> ${vttTime(end)} line:17% position:2.5%,line-left size:26% align:start\n${escaped}`;
}

export function renderManualCaptions(captions: readonly ManualCue[], lang: Lang, typewriter = false) {
  const segmenter = typewriter ? new Intl.Segmenter(lang, { granularity: "grapheme" }) : null;
  const cues = captions.flatMap(({ start, end, text }) => {
    const label = (text[lang]?.trim() || text.cs?.trim() || text.en?.trim() || "")
      .split(/\r?\n/)
      .map((line) => line.trim().replace(/\s+/g, " "))
      .filter(Boolean)
      .join("\n");
    if (!label) return [];
    if (!segmenter) return [vttCue(start, end, label)];

    const letters = [...segmenter.segment(label)].filter(({ segment }) => segment.trim());
    const steps = letters.length - 1;
    if (steps < 1) return [vttCue(start, end, label)];

    // Keep at least two thirds of the step available to read the finished text.
    const interval = Math.min(0.8, (end - start) / 3) / steps;
    if (interval < 0.001) return [vttCue(start, end, label)];
    return letters.map(({ index, segment }, step) =>
      vttCue(start + step * interval, step === steps ? end : start + (step + 1) * interval, label.slice(0, index + segment.length)),
    );
  });
  return `WEBVTT\n\n${cues.join("\n\n")}\n`;
}
