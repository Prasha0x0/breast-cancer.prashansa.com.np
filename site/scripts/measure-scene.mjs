import { lowPixelRatio } from "../src/scene/hardware.ts";
import { withBrowser } from "./preview.mjs";
import { readdir } from "node:fs/promises";
const bundle = (await readdir("dist/_astro")).find((f) =>
  /^scene\.[\w-]+\.js$/.test(f),
);
if (!bundle) throw Error("Missing scene module");
await withBrowser(
  async (origin, browser) => {
    const page = await browser.newPage({
      viewport: { width: 960, height: 540 },
    });
    // Keep the stills player idle while the standalone scene is measured.
    await page.addInitScript(() => localStorage.setItem("breast-cancer-film", "paused"));
    await page.goto(origin + "/?film=stills");
    await page.evaluate(() => document.fonts.ready);
    const stats = await page.evaluate(async ({ file, pixelRatio }) => {
      const api = await import("/_astro/" + file),
        data = await api.loadData();
      const canvas = document.createElement("canvas");
      canvas.width = 960;
      canvas.height = 540;
      document.querySelector("main").replaceChildren(canvas);
      const scene = api.createScene(canvas, data);
      scene.setQuality({ pixelRatio, detail: 0.5 });
      scene.resize(960, 540);
      const gl = canvas.getContext("webgl2");
      const ms = [];
      for (let i = -10; i < 100; i++) {
        await new Promise(requestAnimationFrame);
        const start = performance.now();
        scene.seek(Math.max(0, i / 4));
        // Wait for the frame to render without reading pixels back to the CPU.
        gl.finish();
        if (i >= 0) ms.push({ seconds: i / 4, ms: performance.now() - start });
      }
      ms.sort((a, b) => a.ms - b.ms);
      scene.dispose();
      return {
        viewport: [960, 540],
        buffer: [canvas.width, canvas.height],
        frames: ms.length,
        median: ms[50].ms,
        p95: ms[94].ms,
        max: ms.at(-1).ms,
        slowest: ms.slice(-3),
      };
    }, { file: bundle, pixelRatio: lowPixelRatio });
    console.log(JSON.stringify(stats));
    if (stats.max >= 60) process.exitCode = 1;
  },
  ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
);
