import { writeFile } from "node:fs/promises";
import { withBrowser } from "./preview.mjs";
import config from "../site.config.mjs";

await withBrowser(
  async (origin, browser) => {
    const page = await browser.newPage({
      viewport: { width: 1200, height: 630 },
      deviceScaleFactor: 1,
    });
    await page.goto(origin + "/?film=" + config.film.poster.og);
    await page.waitForFunction(() => window.__film);
    await page.evaluate(async (seconds) => {
      await document.fonts.ready;
      await window.__film.seek(seconds);
      if (document.querySelector("#film").dataset.tier !== "scene")
        throw Error("Expected a live frame");
      for (const selector of [".transport", ".mast"])
        document.querySelector(selector).style.visibility = "hidden";
      document.querySelector(".film-screen").style.paddingTop = "48px";
    }, config.film.poster.og);
    const png = await page.screenshot();
    for (const path of [
      "../figures/social.png",
      "public/og.png",
      "dist/og.png",
    ])
      await writeFile(path, png);
  },
  ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
);
