import { getStonePanelSets, PANEL_HEIGHT_MM, PANEL_WIDTH_MM, type SizeKey } from "./prices";

export const SURFACE_PANEL_HEIGHT_MM = PANEL_HEIGHT_MM;
export const SURFACE_SET_GAP_MM = 50;
export const SURFACE_STATES = ["off", "deluxe", "on"] as const;
export type SurfaceState = (typeof SURFACE_STATES)[number];
export const SURFACE_DEFAULT_STATE = "deluxe" satisfies SurfaceState;
export const SURFACE_DEFAULT_ORIENTATION = "0";
export const SURFACE_FRAME_COLORS = {
  "9005": "#090909",
  "140M": "#b09e7e",
  "150M": "#ab978a",
  "260M": "#a38c52",
  "280M": "#b28740",
} as const;
export type SurfaceFrame = keyof typeof SURFACE_FRAME_COLORS;
export const SURFACE_DEFAULT_FRAME = "9005" satisfies SurfaceFrame;
export const SURFACE_WEB_VERSION = "preview-v1";

export function surfaceFrame(value: string | null | undefined): SurfaceFrame {
  const code = value?.trim().toUpperCase();
  return code && Object.hasOwn(SURFACE_FRAME_COLORS, code) ? code as SurfaceFrame : SURFACE_DEFAULT_FRAME;
}

/** CSS swatches use sRGB, whereas glTF factors and USD colors use linear RGB. */
export function surfaceFrameColor(frame: SurfaceFrame): [number, number, number, number] {
  const hex = SURFACE_FRAME_COLORS[frame];
  const linearChannel = (offset: number) => {
    const srgb = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  };
  return [linearChannel(1), linearChannel(3), linearChannel(5), 1];
}

export const surfacePanelOptions = [
  ...(["l", "xl", "xxl", "xxxl"] as const).map((size) => ({
    id: size,
    label: size.toUpperCase(),
    panels: [size] as readonly SizeKey[],
    set: false,
    stacked: false,
    heightMm: SURFACE_PANEL_HEIGHT_MM,
  })),
  // Both materials share the same 2400 mm master, including split-height sets.
  ...getStonePanelSets("cs").filter((set) => set.totalHeightMm === SURFACE_PANEL_HEIGHT_MM)
    .map(({ id, label, panels, stacked, heightMm }) => ({ id, label, panels, stacked, heightMm, set: true })),
];

export type SurfacePanelSpec = readonly SizeKey[] | {
  panels: readonly SizeKey[];
  stacked: boolean;
  heightMm: number;
};

export function surfacePanelLayout(spec: SurfacePanelSpec) {
  const { panels, stacked, heightMm } = "panels" in spec
    ? spec : { panels: spec, stacked: false, heightMm: SURFACE_PANEL_HEIGHT_MM };
  const gaps = Math.max(0, panels.length - 1) * SURFACE_SET_GAP_MM;
  if (stacked) {
    const width = PANEL_WIDTH_MM[panels[0]];
    const height = panels.length * heightMm + gaps;
    return {
      width,
      height,
      // Geometry starts at the floor, texture coordinates at the top of the decor.
      panels: panels.map((_, index) => {
        const top = height - index * (heightMm + SURFACE_SET_GAP_MM);
        return {
          left: -width / 2, right: width / 2, bottom: top - heightMm, top,
          uLeft: 0, uRight: 1, vTop: index / panels.length, vBottom: (index + 1) / panels.length,
        };
      }),
    };
  }
  const decorWidth = panels.reduce((sum, size) => sum + PANEL_WIDTH_MM[size], 0);
  const width = decorWidth + gaps;
  const textureWidth = Math.max(PANEL_WIDTH_MM.xxxl, decorWidth);
  let offset = 0;
  return {
    width,
    height: heightMm,
    // Physical gaps only affect placement. Each panel takes an adjoining part
    // of the master decor and keeps its full catalog width.
    panels: panels.map((size, index) => {
      const start = offset;
      offset += PANEL_WIDTH_MM[size];
      const gapOffset = index * SURFACE_SET_GAP_MM;
      return {
        left: start + gapOffset - width / 2,
        right: offset + gapOffset - width / 2,
        bottom: 0,
        top: heightMm,
        uLeft: start / textureWidth,
        uRight: offset / textureWidth,
        vTop: 0,
        vBottom: 1,
      };
    }),
  };
}

export function surfaceModelFile(
  option: string,
  state: SurfaceState,
  format: "glb" | "usdz",
  landscape = false,
  frame: SurfaceFrame = SURFACE_DEFAULT_FRAME,
) {
  const orientation = landscape ? "-landscape" : "";
  const appearance = state === "deluxe" ? "deluxe-diffuse" : state;
  // Quick Look needs a precolored asset; model-viewer recolors the GLB in place.
  const frameSuffix = format === "usdz" && frame !== SURFACE_DEFAULT_FRAME ? `-${frame}` : "";
  return `${option}-${appearance}${orientation}${frameSuffix}.${format}`;
}

export function surfaceModelPath(
  pattern: string,
  option: string,
  state: SurfaceState,
  format: "glb" | "usdz",
  landscape = false,
  frame: SurfaceFrame = SURFACE_DEFAULT_FRAME,
) {
  return `/3d/surfaces/${encodeURIComponent(pattern)}/${surfaceModelFile(option, state, format, landscape, frame)}`;
}

export function surfaceWebTextureFile(state: SurfaceState) {
  return state === "off" ? "decor-off.jpg" : "decor-on.jpg";
}

function surfaceWebAssetPath(pattern: string, file: string) {
  return `/3d/surfaces/${encodeURIComponent(pattern)}/${SURFACE_WEB_VERSION}/${file}`;
}

export function surfaceWebModelPath(pattern: string, option: string, state: SurfaceState, landscape = false) {
  return surfaceWebAssetPath(pattern, surfaceModelFile(option, state, "glb", landscape));
}

export function surfaceWebTexturePath(pattern: string, state: SurfaceState) {
  return surfaceWebAssetPath(pattern, surfaceWebTextureFile(state));
}
