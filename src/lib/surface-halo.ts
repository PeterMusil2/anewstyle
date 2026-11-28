import sharp from "sharp";

const spread = 0.165;
const rampStart = 0.375;
const rampEnd = 1 - rampStart;
const textureSize = 128;

/** Sample the same wall-spill gradient at a fixed metric distance on every panel. */
export function panelHaloFaces(left: number, right: number, height: number, z: number) {
  const xs = [left - spread, left, right, right + spread];
  const ys = [-spread, 0, height, height + spread];
  const uvStops = [0, rampStart, rampEnd, 1];
  const faces: { points: number[][]; normal: number[]; uv: number[][] }[] = [];
  for (let y = 0; y < 3; y++) {
    for (let x = 0; x < 3; x++) {
      // The solid panel covers the centre. Keep the outside transition continuous.
      if (x === 1 && y === 1) continue;
      const corners = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]];
      faces.push({
        points: corners.map(([col, row]) => [xs[col], ys[row], z]),
        normal: [0, 0, 1],
        uv: corners.map(([col, row]) => [uvStops[col], 1 - uvStops[row]]),
      });
    }
  }
  return faces;
}

let texture: Promise<Buffer> | undefined;

export function panelHaloTexture() {
  if (texture) return texture;
  const pixels = Buffer.alloc(textureSize * textureSize * 4);
  const distanceFromEdge = (position: number) => Math.max(rampStart - position, position - rampEnd, 0) / rampStart;
  for (let y = 0; y < textureSize; y++) {
    for (let x = 0; x < textureSize; x++) {
      const dx = distanceFromEdge(x / (textureSize - 1));
      const dy = distanceFromEdge(y / (textureSize - 1));
      const distance = Math.hypot(dx, dy) * spread;
      const tail = Math.max(0, Math.min(1, (spread - distance) / 0.04));
      // A subdued reflection near the frame blends into the broader wall spill.
      const near = 0.15 * Math.exp(-((distance / 0.048) ** 2) - distance / 0.042);
      const wide = 0.14 * Math.exp(-((distance / 0.1) ** 2) - distance / 0.082);
      const opacity = (near + wide) * tail ** 2 * (3 - 2 * tail);
      const offset = (y * textureSize + x) * 4;
      pixels[offset] = 244;
      pixels[offset + 1] = 190;
      pixels[offset + 2] = 135;
      pixels[offset + 3] = Math.round(255 * opacity);
    }
  }
  texture = sharp(pixels, { raw: { width: textureSize, height: textureSize, channels: 4 } }).png().toBuffer();
  return texture;
}
