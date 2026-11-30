import { getStonePanelSets, PANEL_WIDTH_MM, type SizeKey } from "./prices";

export const SURFACE_PANEL_HEIGHT_MM = 2400;
export const SURFACE_SET_GAP_MM = 50;
export const SURFACE_STATES = ["off", "deluxe", "on"] as const;
export type SurfaceState = (typeof SURFACE_STATES)[number];
export const SURFACE_DEFAULT_STATE = "deluxe" satisfies SurfaceState;
export const SURFACE_DEFAULT_ORIENTATION = "0";

export const surfacePanelOptions = [
  ...(["l", "xl", "xxl", "xxxl"] as const).map((size) => ({
    id: size,
    label: size.toUpperCase(),
    panels: [size] as readonly SizeKey[],
    set: false,
  })),
  ...getStonePanelSets("cs").map(({ id, label, panels }) => ({ id, label, panels, set: true })),
];

export function surfacePanelLayout(panels: readonly SizeKey[]) {
  const decorWidth = panels.reduce((sum, size) => sum + PANEL_WIDTH_MM[size], 0);
  const width = decorWidth + Math.max(0, panels.length - 1) * SURFACE_SET_GAP_MM;
  const textureWidth = Math.max(PANEL_WIDTH_MM.xxxl, decorWidth);
  let offset = 0;
  return {
    width,
    height: SURFACE_PANEL_HEIGHT_MM,
    // Physical gaps only affect placement. Each panel takes an adjoining part
    // of the master decor and keeps its full catalog width.
    panels: panels.map((size, index) => {
      const start = offset;
      offset += PANEL_WIDTH_MM[size];
      const gapOffset = index * SURFACE_SET_GAP_MM;
      return {
        left: start + gapOffset - width / 2,
        right: offset + gapOffset - width / 2,
        uLeft: start / textureWidth,
        uRight: offset / textureWidth,
      };
    }),
  };
}

export function surfaceModelFile(option: string, state: SurfaceState, format: "glb" | "usdz", landscape = false) {
  const orientation = landscape ? "-landscape" : "";
  const appearance = state === "deluxe" ? "deluxe-diffuse" : state;
  return `${option}-${appearance}${orientation}.${format}`;
}

export function surfaceModelPath(
  pattern: string,
  option: string,
  state: SurfaceState,
  format: "glb" | "usdz",
  landscape = false,
) {
  return `/3d/surfaces/${encodeURIComponent(pattern)}/${surfaceModelFile(option, state, format, landscape)}`;
}
