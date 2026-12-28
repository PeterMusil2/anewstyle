import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import sharp from "sharp";
import { zipSync } from "three/addons/libs/fflate.module.js";
import { surfaceFrameColor, surfacePanelLayout, surfaceWebTextureFile, SURFACE_DEFAULT_FRAME, type SurfaceFrame, type SurfacePanelSpec, type SurfaceState } from "./surface-ar";
import { panelHaloFaces, panelHaloTexture } from "./surface-halo";
import type { SurfacePattern } from "./surface-catalog";

type Face = { points: number[][]; uv?: number[][]; normal: number[] };

export function surfaceModelFaces(
  panels: SurfacePanelSpec,
  category: SurfacePattern["category"],
  landscape = false,
  deluxe = false,
) {
  const layout = surfacePanelLayout(panels);
  const height = layout.height / 1000;
  const back = category === "stone" ? -0.034 : -0.038;
  const frame: Face[] = [];
  const decor: Face[] = [];
  const halo: Face[] = [];
  for (const { left, right, bottom, top, uLeft, uRight, vTop, vBottom } of layout.panels) {
    const x0 = left / 1000;
    const x1 = right / 1000;
    const y0 = bottom / 1000;
    const y1 = top / 1000;
    if (deluxe) halo.push(...panelHaloFaces(x0, x1, y0, y1, back + 0.001));
    const border = 0.003;
    const front = 0;
    const quad = (l: number, r: number, b: number, t: number, z: number) =>
      [[l, b, z], [r, b, z], [r, t, z], [l, t, z]];
    const faceNormal = [0, 0, 1];
    const corners = quad(x0, x1, y0, y1, front);
    const rear = quad(x0, x1, y0, y1, back);
    const inner = quad(x0 + border, x1 - border, y0 + border, y1 - border, front);
    const sideNormals = [[0, -1, 0], [1, 0, 0], [0, 1, 0], [-1, 0, 0]];
    corners.forEach((point, i) => {
      const next = (i + 1) % 4;
      frame.push({ points: [point, corners[next], inner[next], inner[i]], normal: faceNormal });
      frame.push({ points: [point, rear[i], rear[next], corners[next]], normal: sideNormals[i] });
    });
    frame.push({ points: rear.reverse(), normal: [0, 0, -1] });
    const du = (uRight - uLeft) * border / (x1 - x0);
    const dv = (vBottom - vTop) * border / (y1 - y0);
    decor.push({
      points: inner,
      normal: faceNormal,
      uv: [[uLeft + du, vBottom - dv], [uRight - du, vBottom - dv], [uRight - du, vTop + dv], [uLeft + du, vTop + dv]],
    });
  }
  if (landscape) {
    // Rotate the complete layout without rotating or remapping any texture UV.
    for (const face of [...frame, ...decor, ...halo]) {
      face.points = face.points.map(([x, y, z]) => [height / 2 - y, x + layout.width / 2000, z]);
      const [nx, ny, nz] = face.normal;
      face.normal = [-ny, nx, nz];
    }
  }
  return { frame, decor, halo };
}

const textures = new Map<string, Promise<Buffer>>();

async function sourceImage(src: string) {
  if (src.startsWith("/")) return readFile(resolve("public", "." + src));
  const response = await fetch(src, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`Could not load surface texture: ${src} (${response.status})`);
  return Buffer.from(await response.arrayBuffer());
}

export function renderSurfaceTexture(pattern: SurfacePattern, state: "off" | "on") {
  const key = `${pattern.category}:${state}:${pattern[state]}`;
  const cached = textures.get(key);
  if (cached) return cached;
  const generated = (async () => {
    const texture = sharp(await sourceImage(pattern[state]));
    const { width, height } = await texture.metadata();
    const inset = pattern.category === "stone" ? 0.04 : 0;
    const dx = Math.round(width * inset);
    const dy = Math.round(height * inset);
    const extracted = await texture
      .extract({ left: dx, top: dy, width: width - dx * 2, height: height - dy * 2 })
      .flatten({ background: "#444" })
      .toBuffer();
    return sharp(extracted)
      .rotate(width > height ? 90 : 0)
      .resize(640, 1280, { fit: "cover", position: "left", withoutEnlargement: true })
      // The mineral swatches have one source photo each. Simulate their OFF state
      // with the same exposure change, preserving the veins at the same positions.
      .modulate({ brightness: pattern.category === "mineral" && state === "off" ? 0.64 : 1 })
      .jpeg({ quality: 86, mozjpeg: true })
      .toBuffer();
  })();
  textures.set(key, generated);
  return generated;
}

function asGlb({ frame, decor, halo }: ReturnType<typeof surfaceModelFaces>, texture: Buffer | string, haloImage?: Buffer) {
  const chunks: Buffer[] = [];
  const views: { buffer: 0; byteOffset: number; byteLength: number; target?: number }[] = [];
  const accessors: object[] = [];
  let byteOffset = 0;
  const append = (data: Buffer, target?: number) => {
    const index = views.length;
    views.push({ buffer: 0, byteOffset, byteLength: data.length, target });
    const padding = (4 - data.length % 4) % 4;
    chunks.push(data, Buffer.alloc(padding));
    byteOffset += data.length + padding;
    return index;
  };
  const attribute = (values: number[][], bounds = false) => {
    const width = values[0].length;
    const data = Buffer.alloc(values.length * width * 4);
    values.flat().forEach((value, i) => data.writeFloatLE(value, i * 4));
    const min = values[0].map((_, i) => Math.min(...values.map((value) => value[i])));
    const max = values[0].map((_, i) => Math.max(...values.map((value) => value[i])));
    return accessors.push({
      bufferView: append(data, 34962),
      componentType: 5126,
      count: values.length,
      type: `VEC${width}`,
      ...(bounds ? { min: min.map(Math.fround), max: max.map(Math.fround) } : {}),
    }) - 1;
  };
  const primitive = (faces: Face[], material: number) => {
    const corners = [0, 1, 2, 0, 2, 3];
    const POSITION = attribute(faces.flatMap(({ points }) => corners.map((i) => points[i])), true);
    const NORMAL = attribute(faces.flatMap(({ normal }) => corners.map(() => normal)));
    const TEXCOORD_0 = material !== 0 ? attribute(faces.flatMap(({ uv }) => corners.map((i) => uv![i]))) : undefined;
    return { material, attributes: { POSITION, NORMAL, TEXCOORD_0 } };
  };
  const primitives = [primitive(frame, 0), primitive(decor, 1)];
  if (haloImage) primitives.push(primitive(halo, 2));
  const decorImage = typeof texture === "string"
    ? { uri: texture }
    : { bufferView: append(texture), mimeType: "image/jpeg" };
  const haloView = haloImage ? append(haloImage) : undefined;
  const unlit = { KHR_materials_unlit: {} };
  const json = Buffer.from(JSON.stringify({
    asset: { version: "2.0", generator: "ANEW STYLE surface models" },
    extensionsUsed: ["KHR_materials_unlit"],
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives }],
    materials: [
      { name: "Frame", pbrMetallicRoughness: { baseColorFactor: surfaceFrameColor(SURFACE_DEFAULT_FRAME), metallicFactor: 0.5, roughnessFactor: 0.55 } },
      { name: "Decor", pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0 }, extensions: unlit },
      ...(haloImage ? [{
        name: "Halo",
        alphaMode: "BLEND",
        doubleSided: true,
        pbrMetallicRoughness: { baseColorTexture: { index: 1 }, metallicFactor: 0 },
        extensions: unlit,
      }] : []),
    ],
    textures: [{ source: 0, sampler: 0 }, ...(haloImage ? [{ source: 1, sampler: 0 }] : [])],
    samplers: [{ wrapS: 33071, wrapT: 33071 }],
    images: [decorImage, ...(haloImage ? [{ bufferView: haloView, mimeType: "image/png" }] : [])],
    buffers: [{ byteLength: byteOffset }],
    bufferViews: views,
    accessors,
  }));
  const paddedJsonLength = Math.ceil(json.length / 4) * 4;
  const header = Buffer.alloc(20 + paddedJsonLength + 8, 0x20);
  header.write("glTF", 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(header.length + byteOffset, 8);
  header.writeUInt32LE(paddedJsonLength, 12);
  header.write("JSON", 16);
  json.copy(header, 20);
  header.writeUInt32LE(byteOffset, 20 + paddedJsonLength);
  header.writeUInt32LE(0x004e4942, 24 + paddedJsonLength);
  return Buffer.concat([header, ...chunks]);
}

const tuple = (values: number[]) => `(${values.map((value) => Number(value.toFixed(7))).join(", ")})`;

function usdMesh(name: "Frame" | "Decor" | "Halo", faces: Face[]) {
  const points = faces.flatMap((face) => face.points);
  const uv = name !== "Frame" ? faces.flatMap((face) => face.uv!.map(([u, v]) => tuple([u, 1 - v]))) : [];
  const bounds = points[0].map((_, i) => points.map((point) => point[i]));
  return `def Mesh "${name}" (prepend apiSchemas = ["MaterialBindingAPI"]) {
      point3f[] points = [${points.map(tuple).join(", ")}]
      int[] faceVertexCounts = [${faces.map(() => 4).join(", ")}]
      int[] faceVertexIndices = [${points.map((_, index) => index).join(", ")}]
      float3[] extent = [${tuple(bounds.map((axis) => Math.min(...axis)))}, ${tuple(bounds.map((axis) => Math.max(...axis)))}]
      uniform token subdivisionScheme = "none"
      ${name === "Halo" ? "uniform bool doubleSided = true" : ""}
      rel material:binding = </Panel/Materials/${name}>
      ${uv.length ? `texCoord2f[] primvars:st = [${uv.join(", ")}] (interpolation = "vertex")` : ""}
    }`;
}

function usdTexturedMaterial(name: "Decor" | "Halo", file: string, lit: boolean) {
  const material = `/Panel/Materials/${name}`;
  return `def Material "${name}" {
      token outputs:surface.connect = <${material}/PBR.outputs:surface>
      def Shader "PBR" {
        uniform token info:id = "UsdPreviewSurface"
        color3f inputs:diffuseColor.connect = <${material}/Texture.outputs:rgb>
        ${lit ? `color3f inputs:emissiveColor.connect = <${material}/Texture.outputs:rgb>` : ""}
        ${name === "Halo" ? `float inputs:opacity.connect = <${material}/Texture.outputs:a>` : ""}
        float inputs:roughness = ${name === "Halo" ? "1" : "0.82"}
        token outputs:surface
      }
      def Shader "Texture" {
        uniform token info:id = "UsdUVTexture"
        asset inputs:file = @${file}@
        float2 inputs:st.connect = <${material}/UV.outputs:result>
        token inputs:sourceColorSpace = "sRGB"
        token inputs:wrapS = "clamp"
        token inputs:wrapT = "clamp"
        float3 outputs:rgb
        ${name === "Halo" ? "float outputs:a" : ""}
      }
      def Shader "UV" {
        uniform token info:id = "UsdPrimvarReader_float2"
        string inputs:varname = "st"
        float2 outputs:result
      }
    }`;
}

function asUsdz(
  { frame, decor, halo }: ReturnType<typeof surfaceModelFaces>,
  texture: Buffer,
  state: SurfaceState,
  frameFinish: SurfaceFrame,
  haloImage?: Buffer,
) {
  const scene = `#usda 1.0
(
  defaultPrim = "Panel"
  metersPerUnit = 1
  upAxis = "Y"
)
def Xform "Panel" {
  token preliminary:anchoring:type = "plane"
  token preliminary:planeAnchoring:alignment = "horizontal"
  ${usdMesh("Frame", frame)}
  ${usdMesh("Decor", decor)}
  ${haloImage ? usdMesh("Halo", halo) : ""}
  def Scope "Materials" {
    def Material "Frame" {
      token outputs:surface.connect = </Panel/Materials/Frame/PBR.outputs:surface>
      def Shader "PBR" {
        uniform token info:id = "UsdPreviewSurface"
        color3f inputs:diffuseColor = ${tuple(surfaceFrameColor(frameFinish).slice(0, 3))}
        float inputs:metallic = 0.5
        float inputs:roughness = 0.55
        token outputs:surface
      }
    }
    ${usdTexturedMaterial("Decor", "decor.jpg", state !== "off")}
    ${haloImage ? usdTexturedMaterial("Halo", "halo.png", false) : ""}
  }
}
`;
  // A USDZ entry's data starts at a multiple of 64 bytes in an uncompressed zip.
  let offset = 0;
  const entries: Parameters<typeof zipSync>[0] = {};
  const files = { "model.usda": Buffer.from(scene), "decor.jpg": texture, ...(haloImage ? { "halo.png": haloImage } : {}) };
  for (const [name, bytes] of Object.entries(files)) {
    const headerSize = 30 + name.length + 4;
    const padding = (64 - (offset + headerSize) % 64) % 64;
    offset += headerSize + padding + bytes.length;
    entries[name] = [bytes, { extra: { 12345: new Uint8Array(padding) } }];
  }
  return zipSync(entries, { level: 0 });
}

export async function renderSurfaceModel(
  pattern: SurfacePattern,
  panels: SurfacePanelSpec,
  state: SurfaceState,
  format: "glb" | "usdz",
  landscape = false,
  frameFinish: SurfaceFrame = SURFACE_DEFAULT_FRAME,
) {
  const deluxe = state === "deluxe";
  const [texture, haloImage] = await Promise.all([
    renderSurfaceTexture(pattern, state === "off" ? "off" : "on"),
    deluxe ? panelHaloTexture() : undefined,
  ]);
  const geometry = surfaceModelFaces(panels, pattern.category, landscape, deluxe);
  return format === "glb" ? asGlb(geometry, texture, haloImage) : asUsdz(geometry, texture, state, frameFinish, haloImage);
}

export async function renderSurfaceWebModel(
  category: SurfacePattern["category"],
  panels: SurfacePanelSpec,
  state: SurfaceState,
  landscape = false,
) {
  const deluxe = state === "deluxe";
  const geometry = surfaceModelFaces(panels, category, landscape, deluxe);
  return asGlb(geometry, surfaceWebTextureFile(state), deluxe ? await panelHaloTexture() : undefined);
}
