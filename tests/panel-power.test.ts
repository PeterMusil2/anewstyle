import {test, expect} from "bun:test";

test("the power icon has its own touch target inside a non-interactive row",async()=>{
  const view=await Bun.file("src/components/WebPanel.astro").text();
  expect(view).toMatch(/<div class="power-row">\s*<button id="power" aria-label=\{t.power\}>.*?<\/button>\s*<\/div>/);
  expect(view).toMatch(/#power\s*\{[^}]*width:\s*56px;[^}]*height:\s*56px;/);
  const ui=await Bun.file("src/lib/panel-ui.ts").text();
  expect(ui).not.toMatch(/surface\.(onclick|addEventListener)/);
  expect(view).toMatch(/#surface\s*\{[^}]*touch-action:\s*pinch-zoom/);
  expect(ui).not.toMatch(/control\.inert\s*=/);
});
