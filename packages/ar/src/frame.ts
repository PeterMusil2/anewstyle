export const SURFACE_FRAME_COLORS = {
  "9005": "#090909",
  "140M": "#b09e7e",
  "150M": "#ab978a",
  "260M": "#a38c52",
  "280M": "#b28740",
} as const;
export type SurfaceFrame = keyof typeof SURFACE_FRAME_COLORS;
export const SURFACE_DEFAULT_FRAME = "9005" satisfies SurfaceFrame;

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
