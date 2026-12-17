import type { APIRoute } from "astro";
import { getCaptionedManualVideo, getManualYouTubeVideo, manualCaptionTrack, manualVideoKinds, renderManualCaptions } from "../../lib/manual-captions";

export const getStaticPaths = () => manualVideoKinds.flatMap((kind) =>
  (["cs", "en"] as const).flatMap((lang) =>
    [false, true].map((typewriter) => ({
      params: { lang: manualCaptionTrack(kind, lang, typewriter) },
      props: { kind, lang, typewriter },
    })),
  ),
);

export const GET: APIRoute = ({ props }) => {
  const { kind, lang, typewriter } = props;
  const video = getManualYouTubeVideo(kind, lang);
  const captions = video ? getCaptionedManualVideo(kind, video.id)?.captions ?? [] : [];
  return new Response(renderManualCaptions(captions, lang, typewriter), {
    headers: { "Content-Type": "text/vtt; charset=utf-8" },
  });
};
