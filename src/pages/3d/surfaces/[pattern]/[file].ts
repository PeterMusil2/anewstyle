import type { APIRoute, GetStaticPaths } from "astro";
import { surfaceModelFile, surfacePanelOptions, SURFACE_STATES, type SurfaceState } from "../../../../lib/surface-ar";
import { surfaces, type SurfacePattern } from "../../../../lib/surface-catalog";
import { renderSurfaceModel } from "../../../../lib/surface-models";

const formats = [
  { format: "glb", landscape: false },
  { format: "glb", landscape: true },
  { format: "usdz", landscape: false },
] as const;

type Props = {
  pattern: SurfacePattern;
  option: (typeof surfacePanelOptions)[number];
  state: SurfaceState;
  variant: (typeof formats)[number];
};

export const getStaticPaths = (() => surfaces.flatMap((pattern) =>
  surfacePanelOptions.flatMap((option) => SURFACE_STATES.flatMap((state) =>
    formats.map((variant) => ({
      params: { pattern: pattern.id, file: surfaceModelFile(option.id, state, variant.format, variant.landscape) },
      props: { pattern, option, state, variant },
    })),
  )),
)) satisfies GetStaticPaths;

export const GET: APIRoute<Props> = async ({ props: { pattern, option, state, variant } }) => {
  const { format, landscape } = variant;
  const model = await renderSurfaceModel(pattern, option.panels, state, format, landscape);
  return new Response(new Uint8Array(model), {
    headers: { "Content-Type": format === "usdz" ? "model/vnd.usdz+zip" : "model/gltf-binary" },
  });
};
