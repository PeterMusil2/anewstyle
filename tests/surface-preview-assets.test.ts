import { describe, expect, test } from "bun:test";
import { surfaceModelPath, surfacePanelOptions, SURFACE_STATES, surfaceWebModelPath, surfaceWebTexturePath } from "../src/lib/surface-ar";
import { mineralSurfaces, stoneSurfaces, surfaces } from "../src/lib/surface-catalog";
import { renderSurfaceModel, renderSurfaceWebModel } from "../src/lib/surface-models";
import { GET as getNative, getStaticPaths as nativePaths } from "../src/pages/3d/surfaces/[pattern]/[file]";
import { GET, getStaticPaths } from "../src/pages/3d/surfaces/[pattern]/[version]/[file]";

function decodeGlb(model: Uint8Array) {
  const bytes = Buffer.from(model);
  const jsonLength = bytes.readUInt32LE(12);
  expect(bytes.toString("ascii", 0, 4)).toBe("glTF");
  expect(bytes.readUInt32LE(8)).toBe(bytes.length);
  const json = JSON.parse(bytes.toString("utf8", 20, 20 + jsonLength));
  const binaryOffset = 28 + jsonLength;
  return {
    json,
    view(index: number) {
      const { byteOffset, byteLength } = json.bufferViews[index];
      return bytes.subarray(binaryOffset + byteOffset, binaryOffset + byteOffset + byteLength);
    },
  };
}

describe("shared browser preview assets", () => {
  const routes = getStaticPaths();
  const byUrl = new Map(
    routes.map((route) => {
      const { pattern, version, file } = route.params;
      return [`/3d/surfaces/${pattern}/${version}/${file}`, route.props];
    }),
  );

  test("publishes every web model and one texture per off/on pair", () => {
    expect(byUrl.size).toBe(routes.length);
    expect(routes.filter(({ props }) => props.kind === "texture")).toHaveLength(surfaces.length * 2);
    for (const { id } of surfaces) {
      for (const state of SURFACE_STATES) {
        expect(byUrl.has(surfaceWebTexturePath(id, state))).toBe(true);
        for (const { id: size } of surfacePanelOptions) {
          expect(byUrl.has(surfaceWebModelPath(id, size, state))).toBe(true);
          expect(byUrl.has(surfaceWebModelPath(id, size, state, true))).toBe(true);
        }
      }
      expect(surfaceWebTexturePath(id, "deluxe")).toBe(surfaceWebTexturePath(id, "on"));
      expect(surfaceWebTexturePath(id, "off")).not.toBe(surfaceWebTexturePath(id, "on"));
    }
  });

  test("SQUARE DUO uses the same stacked geometry in browser and Android route output", async () => {
    const duo = surfacePanelOptions.find((option) => option.label === "SQUARE DUO")!;
    const nativeRoutes = nativePaths();
    for (const pattern of [stoneSurfaces[0], mineralSurfaces[0]]) {
      for (const landscape of [false, true]) {
        const path = surfaceModelPath(pattern.id, duo.id, "deluxe", "glb", landscape);
        const route = nativeRoutes.find(({ params }) => `/3d/surfaces/${params.pattern}/${params.file}` === path)!;
        const preview = surfaceWebModelPath(pattern.id, duo.id, "deluxe", landscape);
        const nativeResponse = await getNative({ props: route.props } as Parameters<typeof getNative>[0]);
        const webResponse = await GET({ props: byUrl.get(preview) } as Parameters<typeof GET>[0]);
        const native = decodeGlb(new Uint8Array(await nativeResponse.arrayBuffer()));
        const web = decodeGlb(new Uint8Array(await webResponse.arrayBuffer()));
        expect(web.json.accessors).toEqual(native.json.accessors);
        for (const { bufferView } of native.json.accessors) {
          expect(web.view(bufferView).equals(native.view(bufferView))).toBe(true);
        }
        const [frame, decor, halo] = web.json.meshes[0].primitives;
        expect(web.json.accessors[decor.attributes.POSITION].count).toBe(12);
        expect(web.json.accessors[halo.attributes.POSITION].count).toBe(2 * 8 * 6);
        const bounds = web.json.accessors[frame.attributes.POSITION];
        expect(bounds.max[0] - bounds.min[0]).toBeCloseTo(landscape ? 2.45 : 1.2, 6);
        expect(bounds.max[1] - bounds.min[1]).toBeCloseTo(landscape ? 1.2 : 2.45, 6);
        const positions = web.view(bounds.bufferView);
        const rearEdges = new Set<number>();
        for (let i = 0; i < positions.length; i += 12) {
          if (positions.readFloatLE(i + 8) < 0) {
            rearEdges.add(Math.round(1000 * positions.readFloatLE(i + (landscape ? 0 : 4))));
          }
        }
        expect([...rearEdges].sort((a, b) => a - b)).toEqual(
          landscape ? [-1225, -25, 25, 1225] : [0, 1200, 1250, 2450],
        );
      }
    }
  });

  test("web GLB shares the exact decor bytes while preserving the original geometry and halo", async () => {
    const pattern = stoneSurfaces[0];
    const panels = ["l", "xxl"] as const;
    const native = decodeGlb(await renderSurfaceModel(pattern, panels, "deluxe", "glb", true));
    const previewUrl = surfaceWebModelPath(pattern.id, "l-xxl", "deluxe", true);
    const model = await renderSurfaceWebModel(pattern.category, panels, "deluxe", true);
    const web = decodeGlb(model);
    expect(model.byteLength).toBeLessThan(20_000);
    expect(web.json.meshes).toEqual(native.json.meshes);
    expect(web.json.accessors).toEqual(native.json.accessors);
    expect(web.json.materials).toEqual(native.json.materials);
    for (const { bufferView } of native.json.accessors) {
      expect(web.view(bufferView).equals(native.view(bufferView))).toBe(true);
    }
    expect(web.view(web.json.images[1].bufferView).equals(native.view(native.json.images[1].bufferView))).toBe(true);
    expect(web.json.images[0]).toEqual({ uri: "decor-on.jpg" });

    const small = decodeGlb(await renderSurfaceWebModel(pattern.category, ["l"], "deluxe"));
    expect(small.json.images[0]).toEqual(web.json.images[0]);
    const textureUrl = new URL(web.json.images[0].uri, `https://anewstyle.cz${previewUrl}`).pathname;
    expect(textureUrl).toBe(surfaceWebTexturePath(pattern.id, "on"));

    const texture = await GET({ props: byUrl.get(textureUrl) } as Parameters<typeof GET>[0]);
    expect(texture.headers.get("Content-Type")).toBe("image/jpeg");
    expect(Buffer.from(await texture.arrayBuffer()).equals(native.view(native.json.images[0].bufferView))).toBe(true);
    const generatedModel = await GET({ props: byUrl.get(previewUrl) } as Parameters<typeof GET>[0]);
    expect(generatedModel.headers.get("Content-Type")).toBe("model/gltf-binary");
    expect(Buffer.from(await generatedModel.arrayBuffer()).equals(model)).toBe(true);
  });

  test("OFF loads its own shared texture and has no halo mesh", async () => {
    const pattern = mineralSurfaces[0];
    const web = decodeGlb(await renderSurfaceWebModel(pattern.category, ["xxxl"], "off"));
    expect(web.json.images).toEqual([{ uri: "decor-off.jpg" }]);
    expect(web.json.materials.map(({ name }: { name: string }) => name)).toEqual(["Frame", "Decor"]);
    const native = decodeGlb(await renderSurfaceModel(pattern, ["xxxl"], "off", "glb"));
    const textureUrl = surfaceWebTexturePath(pattern.id, "off");
    const texture = await GET({ props: byUrl.get(textureUrl) } as Parameters<typeof GET>[0]);
    expect(Buffer.from(await texture.arrayBuffer()).equals(native.view(native.json.images[0].bufferView))).toBe(true);
  });
});
