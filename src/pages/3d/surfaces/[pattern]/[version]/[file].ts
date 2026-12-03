import type { APIRoute, GetStaticPaths } from "astro";
import { surfaceModelFile, surfacePanelOptions, surfaceWebTextureFile, SURFACE_STATES, SURFACE_WEB_VERSION, type SurfaceState } from "../../../../../lib/surface-ar";
import { surfaces, type SurfacePattern } from "../../../../../lib/surface-catalog";
import { renderSurfaceTexture, renderSurfaceWebModel } from "../../../../../lib/surface-models";

type Props = { pattern: SurfacePattern } & (
  { kind: "texture"; state: "off" | "on" } |
  { kind: "model"; state: SurfaceState; panels: (typeof surfacePanelOptions)[number]["panels"]; landscape: boolean }
);

export const getStaticPaths = (() => surfaces.flatMap((pattern) => {
  const params = { pattern: pattern.id, version: SURFACE_WEB_VERSION };
  return [
    ...(["off", "on"] as const).map((state) => ({
      params: { ...params, file: surfaceWebTextureFile(state) },
      props: { pattern, kind: "texture", state } satisfies Props,
    })),
    ...surfacePanelOptions.flatMap((option) => SURFACE_STATES.flatMap((state) =>
      [false, true].map((landscape) => ({
        params: { ...params, file: surfaceModelFile(option.id, state, "glb", landscape) },
        props: { pattern, kind: "model", state, panels: option.panels, landscape } satisfies Props,
      })),
    )),
  ];
})) satisfies GetStaticPaths;

export const GET: APIRoute<Props> = async ({ props }) => {
  if (props.kind === "texture") {
    const bytes = await renderSurfaceTexture(props.pattern, props.state);
    return new Response(new Uint8Array(bytes), { headers: { "Content-Type": "image/jpeg" } });
  }
  const model = await renderSurfaceWebModel(props.pattern.category, props.panels, props.state, props.landscape);
  return new Response(new Uint8Array(model), { headers: { "Content-Type": "model/gltf-binary" } });
};
