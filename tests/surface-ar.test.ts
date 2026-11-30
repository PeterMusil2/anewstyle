import { describe, expect, test } from "bun:test";
import sharp from "sharp";
import { getStonePanelSets, PANEL_WIDTH_MM } from "../src/lib/prices";
import { surfaceModelPath, surfacePanelLayout, surfacePanelOptions, SURFACE_DEFAULT_ORIENTATION, SURFACE_DEFAULT_STATE, SURFACE_STATES } from "../src/lib/surface-ar";
import { mineralSurfaces, stoneSurfaces, surfaces } from "../src/lib/surface-catalog";
import { renderSurfaceModel, surfaceModelFaces } from "../src/lib/surface-models";
import { getStaticPaths } from "../src/pages/3d/surfaces/[pattern]/[file]";

describe("surface preview and AR", () => {
  test("shows all sizes and sets as one visible radio group and keeps the ready state silent", async () => {
    const markup = await Bun.file("src/components/product/SurfacePreview.astro").text();
    const client = await Bun.file("src/lib/surface-preview.ts").text();
    expect(markup).toContain("<fieldset data-surface-sizes");
    expect(markup).toContain('type="radio" name="surface-size" value={id} checked={id === "xxxl"}');
    expect(markup).toContain("surfacePanelOptions.filter((option) => !option.set)");
    expect(markup).toContain("surfacePanelOptions.filter((option) => option.set)");
    expect(markup).not.toContain("data-surface-option");
    expect(markup).not.toContain("products.arReady");
    expect(markup).not.toContain("products.arPhotos");
    expect(markup).toContain('role="status"');
    expect(markup).toContain('deluxe: t("showcase.btn3")');
    expect(client).toContain('destination.searchParams.set("ar-state", state.value)');
    expect(client).toContain('querySelector<HTMLInputElement>("input:checked")?.value');
    expect(client).toContain('input.value === query.get("ar-size")');
    expect(client).toContain("requestedSize.checked = true");
    expect(client).toContain('showStatus("error")');
    expect(client).toMatch(/viewer\.dataset\.loaded = "";\s+showStatus\(\);/);
  });

  test("opens a lit portrait model with HALO by default and keeps AR launch outside the scrollable body", async () => {
    expect(SURFACE_DEFAULT_ORIENTATION).toBe("0");
    for (const { id } of surfaces) {
      expect(surfaceModelPath(id, "l", SURFACE_DEFAULT_STATE, "glb")).toEndWith("/l-deluxe-diffuse.glb");
      expect(surfaceModelPath(id, "l", SURFACE_DEFAULT_STATE, "usdz")).toEndWith("/l-deluxe-diffuse.usdz");
    }
    const markup = await Bun.file("src/components/product/SurfacePreview.astro").text();
    expect(markup).toContain("selected={state === SURFACE_DEFAULT_STATE}");
    expect(markup).toContain("value={SURFACE_DEFAULT_ORIENTATION} selected");
    expect(markup).toMatch(/<\/div>\s*<div data-surface-actions hidden[^>]*>\s*<Button data-surface-launch/);
    const css = await Bun.file("src/styles/effects.css").text();
    expect(css).toMatch(/\.surface-preview\[open\] \{[\s\S]*?grid-template-rows: auto minmax\(0, 1fr\) auto;/);
    expect(css).toMatch(/\.surface-preview__body \{[\s\S]*?overflow: auto;/);
  });

  test("all patterns have every size, price-list set and lighting state on both platforms", () => {
    expect(surfacePanelOptions.filter((option) => !option.set).map((option) => option.id)).toEqual(Object.keys(PANEL_WIDTH_MM));
    expect(surfacePanelOptions.filter((option) => option.set).map((option) => option.id)).toEqual(
      getStonePanelSets("cs").map((set) => set.id),
    );
    const routes = getStaticPaths();
    const urls = new Set(routes.map(({ params }) => `/3d/surfaces/${params.pattern}/${params.file}`));
    expect(urls.size).toBe(routes.length);
    for (const { id } of surfaces) {
      for (const option of surfacePanelOptions) {
        for (const state of SURFACE_STATES) {
          expect(urls.has(surfaceModelPath(id, option.id, state, "glb", true))).toBe(true);
          for (const format of ["glb", "usdz"] as const) {
            expect(urls.has(surfaceModelPath(id, option.id, state, format))).toBe(true);
          }
        }
      }
    }
  });

  test("each smaller panel uses the left edge and a proportionate width of the master decor", () => {
    for (const size of ["l", "xl", "xxl", "xxxl"] as const) {
      const layout = surfacePanelLayout([size]);
      expect(layout.height).toBe(2400);
      expect(layout.panels[0]).toEqual({
        left: -PANEL_WIDTH_MM[size] / 2,
        right: PANEL_WIDTH_MM[size] / 2,
        uLeft: 0,
        uRight: PANEL_WIDTH_MM[size] / PANEL_WIDTH_MM.xxxl,
      });
    }
  });

  test("sets cut a single continuous decor with physical seams between the panels", () => {
    for (const { panels } of getStonePanelSets("cs")) {
      const layout = surfacePanelLayout(panels);
      expect(layout.panels).toHaveLength(panels.length);
      expect(layout.panels[0].uLeft).toBe(0);
      expect(layout.panels.at(-1)?.uRight).toBe(1);
      for (const [index, current] of layout.panels.entries()) {
        expect(current.right - current.left).toBe(PANEL_WIDTH_MM[panels[index]]);
        const next = layout.panels[index + 1];
        if (!next) break;
        expect(next.left - current.right).toBe(50);
        expect(next.uLeft).toBe(current.uRight);
      }
      expect(surfaceModelFaces(panels, "stone").decor).toHaveLength(panels.length);
    }
  });

  test("landscape turns the complete set and retains the same texture coordinates", () => {
    const portrait = surfaceModelFaces(["l", "xxl"], "mineral");
    const landscape = surfaceModelFaces(["l", "xxl"], "mineral", true);
    expect(landscape.decor.map((face) => face.uv)).toEqual(portrait.decor.map((face) => face.uv));
    const points = landscape.frame.flatMap((face) => face.points);
    expect(Math.min(...points.map(([x]) => x))).toBe(-1.2);
    expect(Math.max(...points.map(([x]) => x))).toBe(1.2);
    expect(Math.min(...points.map(([, y]) => y))).toBe(0);
    expect(Math.max(...points.map(([, y]) => y))).toBeCloseTo(1.25);
  });

  test("DELUXE places a separate Halo behind each panel and along both sides of every gap", () => {
    for (const category of ["stone", "mineral"] as const) {
      for (const { panels } of getStonePanelSets("cs")) {
        const layout = surfacePanelLayout(panels);
        const base = surfaceModelFaces(panels, category);
        const deluxe = surfaceModelFaces(panels, category, false, true);
        expect(base.halo).toHaveLength(0);
        expect(deluxe.frame).toEqual(base.frame);
        expect(deluxe.decor).toEqual(base.decor);
        expect(deluxe.halo).toHaveLength(panels.length * 8);
        const rear = Math.min(...deluxe.frame.flatMap((face) => face.points.map(([, , z]) => z)));
        for (const [index, { left, right }] of layout.panels.entries()) {
          const ring = deluxe.halo.slice(index * 8, index * 8 + 8);
          const points = ring.flatMap((face) => face.points);
          expect(Math.min(...points.map(([x]) => x))).toBeLessThan(left / 1000);
          expect(Math.max(...points.map(([x]) => x))).toBeGreaterThan(right / 1000);
          expect(points.every(([, , z]) => z > rear && z < 0)).toBe(true);
        }
      }
    }
  });

  test("DELUXE GLB keeps the front light texture and adds one transparent Halo texture", async () => {
    const decode = (bytes: Buffer) => {
      const length = bytes.readUInt32LE(12);
      const json = JSON.parse(bytes.toString("utf8", 20, 20 + length));
      const bin = 28 + length;
      return { json, image: (index: number) => {
        const view = json.bufferViews[json.images[index].bufferView];
        return bytes.subarray(bin + view.byteOffset, bin + view.byteOffset + view.byteLength);
      } };
    };
    const on = decode(Buffer.from(await renderSurfaceModel(stoneSurfaces[0], ["l", "l", "l"], "on", "glb")));
    const deluxe = decode(Buffer.from(await renderSurfaceModel(stoneSurfaces[0], ["l", "l", "l"], "deluxe", "glb")));
    expect(on.json.meshes[0].primitives).toHaveLength(2);
    expect(deluxe.json.meshes[0].primitives).toHaveLength(3);
    expect(deluxe.json.materials[2]).toMatchObject({ name: "Halo", alphaMode: "BLEND", doubleSided: true });
    expect(deluxe.json.images[1].mimeType).toBe("image/png");
    expect(deluxe.image(0).equals(on.image(0))).toBe(true);
    const { data, info } = await sharp(deluxe.image(1)).raw().toBuffer({ resolveWithObject: true });
    expect(info.channels).toBe(4);
    const alphaAt = (fraction: number) =>
      data[(Math.floor(info.height / 2) * info.width + Math.round(fraction * (info.width - 1))) * info.channels + 3];
    // The bright spot is kept below a third opacity and the wider spill fades to zero.
    expect(alphaAt(0.625)).toBeGreaterThan(60);
    expect(alphaAt(0.625)).toBeLessThan(85);
    expect(alphaAt(0.78)).toBeGreaterThan(7);
    expect(alphaAt(0.78)).toBeLessThan(alphaAt(0.7));
    expect(alphaAt(1)).toBe(0);
  });

  test("emits a metre-scale GLB with an embedded texture and unlit decor", async () => {
    const bytes = Buffer.from(await renderSurfaceModel(stoneSurfaces[0], ["l", "xxl"], "on", "glb"));
    const jsonLength = bytes.readUInt32LE(12);
    expect(bytes.toString("ascii", 0, 4)).toBe("glTF");
    expect(bytes.readUInt32LE(8)).toBe(bytes.length);
    const model = JSON.parse(bytes.toString("utf8", 20, 20 + jsonLength));
    const bounds = model.accessors[model.meshes[0].primitives[0].attributes.POSITION];
    expect(bounds.min[0]).toBeCloseTo(-0.625);
    expect(bounds.max[0]).toBeCloseTo(0.625);
    expect(bounds.max[1]).toBeCloseTo(2.4);
    expect(model.materials[1].extensions.KHR_materials_unlit).toEqual({});
    const texture = 28 + jsonLength + model.bufferViews[model.images[0].bufferView].byteOffset;
    expect([...bytes.subarray(texture, texture + 2)]).toEqual([0xff, 0xd8]);
  });

  test("packs the same geometry with its texture into an aligned Quick Look asset", async () => {
    const bytes = Buffer.from(await renderSurfaceModel(mineralSurfaces[0], ["xl", "xl"], "deluxe", "usdz"));
    const contents = new Map<string, Buffer>();
    for (let offset = 0; bytes.readUInt32LE(offset) === 0x04034b50;) {
      const nameStart = offset + 30;
      const nameEnd = nameStart + bytes.readUInt16LE(offset + 26);
      const dataStart = nameEnd + bytes.readUInt16LE(offset + 28);
      const dataEnd = dataStart + bytes.readUInt32LE(offset + 18);
      expect(dataStart % 64).toBe(0);
      expect(bytes.readUInt16LE(offset + 8)).toBe(0);
      contents.set(bytes.toString("utf8", nameStart, nameEnd), bytes.subarray(dataStart, dataEnd));
      offset = dataEnd;
    }
    expect([...contents.keys()]).toEqual(["model.usda", "decor.jpg", "halo.png"]);
    const scene = contents.get("model.usda")!.toString();
    expect(scene).toContain("metersPerUnit = 1");
    expect(scene).toContain("faceVertexCounts = [4, 4]");
    expect(scene).toContain("asset inputs:file = @decor.jpg@");
    expect(scene).toContain('def Mesh "Halo"');
    expect(scene).toContain("float inputs:opacity.connect = </Panel/Materials/Halo/Texture.outputs:a>");
    expect(scene).toContain("asset inputs:file = @halo.png@");
  });
});
