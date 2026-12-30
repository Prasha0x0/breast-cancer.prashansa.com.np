import assert from "node:assert/strict";
import sharp from "sharp";
import { checkShortCaptions } from "./check-short-captions.mjs";
import { featuredRow } from "../src/lib/illustration.ts";

// Locate the illuminated vote dial in the rendered picture. The filled ochre
// marks locate its centre; the open teal marks are verified independently.
function readVotes(data, info, diameter, votes, portrait) {
  const { width, height, channels } = info;
  const orbit = (diameter * 119) / 384,
    mark = (diameter * 11) / 384;
  const offsets = votes.map((_, i) => {
    const a = (i * Math.PI * 2) / votes.length - Math.PI / 2;
    return [Math.round(orbit * Math.cos(a)), Math.round(orbit * Math.sin(a))];
  });
  const address = (x, y) => (y * width + x) * channels;
  const filled = offsets.filter((_, i) => votes[i]);
  const ochre = (k) =>
    data[k] > 150 &&
    data[k] - data[k + 1] > 25 &&
    data[k + 1] - data[k + 2] > 24;
  const teal = (k) =>
    data[k + 1] > 96 &&
    data[k + 1] - data[k] > 20 &&
    data[k + 2] - data[k] > 12;
  for (let y = Math.ceil(orbit + mark); y < height - orbit - mark; y++) {
    for (
      let x = Math.ceil(portrait ? orbit : width * 0.48);
      x < width - orbit;
      x++
    ) {
      if (!filled.every(([dx, dy]) => ochre(address(x + dx, y + dy)))) continue;
      const ok = offsets.every(([dx, dy], i) => {
        if (votes[i]) return true;
        const cx = x + dx,
          cy = y + dy;
        if (data[address(cx, cy)] > 125) return false;
        // The centre of a hollow mark is dark. Its circumference is teal.
        return [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ].some(([sx, sy]) =>
          teal(address(Math.round(cx + mark * sx), Math.round(cy + mark * sy))),
        );
      });
      if (ok) return { x, y, r: orbit + mark };
    }
  }
  assert.fail(
    "Could not read the model votes in order at " + width + " × " + height,
  );
}

export async function checkFeaturedSample(browser, origin, film) {
  const sample = film.samples.find((row) => row.id === featuredRow);
  const positive = sample.votes.filter(Boolean).length;
  const sizes = [
    [1280, 720],
    [1440, 900],
    [1920, 1080],
    [2560, 1440],
    [768, 900],
    [650, 661],
    [650, 660],
    [390, 844],
    [360, 640],
    [320, 568],
  ];
  const viewports = sizes.map(([width, height]) => ({
    width,
    height,
    colorScheme: "light",
    short: false,
  }));
  for (const [width, height] of [
    [320, 480],
    [568, 320],
    [667, 375],
    [844, 390],
  ]) {
    for (const colorScheme of ["light", "dark"])
      viewports.push({ width, height, colorScheme, short: true });
  }
  const views = viewports.flatMap((view) =>
    ["scene", "stills", "static"].map((mode) => ({ ...view, mode })),
  );
  for (const { width, height, colorScheme, short, mode } of views) {
    const page = await browser.newPage({
      viewport: { width, height },
      colorScheme,
      javaScriptEnabled: mode !== "static",
    });
    try {
      await page.goto(
        origin +
          (mode === "static"
            ? "/"
            : "/?film=" + (mode === "scene" ? "0" : "stills")),
      );
      let assetWidth = width,
        assetHeight = height;
      if (mode !== "static") {
        await page.waitForFunction(() => window.__film);
        await page.evaluate(() => window.__film.seek(0));
        assert.equal(
          await page.locator("#film").getAttribute("data-tier"),
          mode,
        );
      }
      if (mode !== "scene") {
        [assetWidth, assetHeight] = await page
          .locator(".film-poster img")
          .evaluate(async (img) => {
            await img.decode();
            return [img.naturalWidth, img.naturalHeight];
          });
      }
      await page.evaluate(() => document.fonts.ready);
      const copy = page.locator(".film-cue").first();
      assert.equal(await copy.locator("h2").innerText(), "Sample " + sample.id);
      assert.deepEqual(await copy.locator("li").allInnerTexts(), [
        sample.votes.length - positive + " benign votes",
        positive + " malignant votes",
      ]);
      const copyBox = await page.locator(".film-copy").boundingBox();
      const controls = await page.locator(".transport").boundingBox();
      const explanation = copy.locator(".opening-votes p");
      assert.ok(
        await explanation.isVisible(),
        "Opening explanation hidden at " + width + " in " + mode,
      );
      const lines = await explanation.evaluate((el) => {
        const range = new Range();
        range.selectNodeContents(el);
        return [...range.getClientRects()].map((r) => ({
          top: r.top,
          bottom: r.bottom,
          left: r.left,
          right: r.right,
        }));
      });
      assert.ok(lines.length > 0);
      for (const line of lines) {
        assert.ok(
          line.top >= copyBox.y - 1 &&
            line.bottom <= copyBox.y + copyBox.height + 1 &&
            line.left >= copyBox.x - 1 &&
            line.right <= copyBox.x + copyBox.width + 1 &&
            line.bottom < controls.y,
          "Opening explanation clipped at " + width + " in " + mode,
        );
      }
      const scale = Math.max(width / assetWidth, height / assetHeight);
      const diameter =
        Math.min(assetWidth * 0.31, assetHeight * 0.235, 196) * scale;
      const { data, info } = await sharp(await page.screenshot())
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      const { x, y, r } = readVotes(
        data,
        info,
        diameter,
        sample.votes,
        width <= 650 && height >= width,
      );
      assert.ok(y + r < controls.y, "Vote under transport");
      assert.ok(
        y - r > copyBox.y + copyBox.height || x - r > copyBox.x + copyBox.width,
        "Vote under title",
      );
      if (mode !== "static") {
        await page.evaluate(() => window.__film.seek(19.65));
        const title = page.locator("#film-title");
        const clip = await title.boundingBox();
        const sheet = await page.evaluateHandle(() => {
          const sheet = new CSSStyleSheet();
          sheet.replaceSync(
            ".film-copy,.film-screen::before{visibility:hidden!important}",
          );
          document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
          return sheet;
        });
        const stats = await sharp(await page.screenshot({ clip }))
          .removeAlpha()
          .stats();
        assert.ok(
          stats.channels.every((c) => c.max < 129),
          "A bright slide crosses the Votes title at " + width + " in " + mode,
        );
        await page.evaluate((s) => {
          document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
            (sheet) => sheet !== s,
          );
        }, sheet);
      }
      if (short)
        await checkShortCaptions(
          page,
          film,
          sample,
          mode,
          width + " × " + height + " " + colorScheme + " " + mode,
        );
    } finally {
      await page.close();
    }
  }
  // Reframe a loaded chapter in place. The media source must follow the
  // viewport even when the visitor has paused the film on the Votes chapter.
  const page = await browser.newPage({ viewport: { width: 320, height: 568 } });
  try {
    await page.goto(origin + "/?film=stills");
    await page.waitForFunction(() => window.__film);
    await page.evaluate(() => window.__film.seek(19.65));
    for (const [width, height, suffix] of [
      [320, 568, "short"],
      [650, 660, "square"],
      [390, 844, "portrait"],
      [768, 900, "tablet"],
      [1280, 720, "wide"],
    ]) {
      await page.setViewportSize({ width, height });
      await page.waitForFunction(
        (name) => {
          const img = document.querySelectorAll(".film-stills img")[4];
          return (
            img.complete &&
            img.currentSrc.endsWith(name) &&
            Number(img.style.opacity) === 1
          );
        },
        "/film/votes-" + suffix + ".webp",
      );
      await page
        .locator(".film-stills img")
        .nth(4)
        .evaluate((img) => img.decode());
    }
  } finally {
    await page.close();
  }
}
