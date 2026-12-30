import assert from "node:assert/strict";
import config from "../site.config.mjs";
import { descriptiveCounts, frameAt } from "../src/scene/timeline.ts";

async function captionBounds(page) {
  return page.evaluate(() => {
    const copy = document.querySelector(".film-copy"),
      box = copy.getBoundingClientRect();
    const bar = document.querySelector(".transport").getBoundingClientRect();
    const mast = document.querySelector(".mast").getBoundingClientRect();
    const art = document.querySelector(".film-art").getBoundingClientRect();
    const notice = copy.querySelector(".study-note").getBoundingClientRect();
    const walker = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT);
    const clipped = [];
    while (walker.nextNode()) {
      if (!walker.currentNode.textContent.trim()) continue;
      const range = new Range();
      range.selectNodeContents(walker.currentNode);
      for (const line of range.getClientRects()) {
        if (!line.width || !line.height) continue;
        if (
          line.top < box.top - 1 ||
          line.bottom > box.bottom + 1 ||
          line.left < box.left - 1 ||
          line.right > box.right + 1 ||
          line.top < mast.bottom - 1 ||
          line.bottom > bar.top + 1
        ) {
          clipped.push(walker.currentNode.textContent.trim());
          break;
        }
      }
    }
    return {
      clipped,
      noticeClearance: notice.top - mast.bottom,
      scroll: Math.max(
        copy.scrollHeight - copy.clientHeight,
        copy.scrollWidth - copy.clientWidth,
      ),
      fullScreen:
        art.x === 0 &&
        art.y === 0 &&
        art.width === innerWidth &&
        art.height === innerHeight,
      font: parseFloat(
        getComputedStyle(copy.querySelector(".film-cue:not([hidden]) p"))
          .fontSize,
      ),
    };
  });
}

async function checkReading(page, counts, sample, changed, mode) {
  const summary = page.locator(".transcript summary");
  const film = page.locator("#film");
  const height = await film.evaluate((el) => el.offsetHeight);
  if (mode === "static") {
    await summary.click();
  } else {
    await summary.focus();
    await page.keyboard.press("Enter");
  }
  const reader = page.getByRole("region", { name: "Film transcript" });
  const sections = reader.locator("section");
  assert.equal(await sections.count(), config.film.chapters.length);
  for (const section of await sections.all()) {
    assert.ok(await section.locator("h2").isVisible());
    assert.ok(await section.locator("p").first().isVisible());
  }
  assert.match(
    await sections.first().innerText(),
    new RegExp("Sample " + sample.id),
  );
  assert.match(
    await sections.nth(3).innerText(),
    new RegExp("marks " + changed + " samples"),
  );
  const last = sections.last();
  assert.match(
    await last.innerText(),
    new RegExp(
      "recorded benign and predicted malignant: " + counts.falseAlarms,
      "i",
    ),
  );
  assert.match(
    await last.innerText(),
    new RegExp(
      "recorded malignant and predicted benign: " + counts.missed,
      "i",
    ),
  );
  if (mode !== "static") {
    assert.equal(await film.evaluate((el) => el.offsetHeight), height);
    const bounds = await reader.evaluate((el) => ({
      top: el.getBoundingClientRect().top,
      mast: document.querySelector(".mast").getBoundingClientRect().bottom,
      bottom: el.getBoundingClientRect().bottom,
      transport: document.querySelector(".transport").getBoundingClientRect().top,
      overflow: el.scrollHeight - el.clientHeight,
      outer: scrollY,
    }));
    assert.ok(
      bounds.top >= bounds.mast - 1 &&
        bounds.bottom <= bounds.transport + 1 &&
        bounds.overflow > 0,
      JSON.stringify(bounds),
    );
    await page.keyboard.press("Tab");
    assert.ok(await reader.evaluate((el) => el === document.activeElement));
    await page.keyboard.press("End");
    await page.waitForFunction(() => {
      const el = document.querySelector(".transcript .reading");
      return el.scrollTop > 0 && el.scrollHeight - el.clientHeight - el.scrollTop <= 1;
    });
    assert.equal(await page.evaluate(() => scrollY), bounds.outer);
    await page.keyboard.press("Escape");
    assert.ok(!(await reader.isVisible()));
    assert.ok(await summary.evaluate((el) => el === document.activeElement));
    return;
  }
  await last.locator("h2").scrollIntoViewIfNeeded();
  const layout = await reader.evaluate((el) => ({
    overflow: el.scrollHeight - el.clientHeight,
    inner: el.scrollTop,
    outer: scrollY,
    followedByStory:
      el.getBoundingClientRect().bottom <=
      document.querySelector("#story").getBoundingClientRect().top + 1,
  }));
  assert.ok(
    layout.overflow <= 1 &&
      layout.inner === 0 &&
      layout.outer > 0 &&
      layout.followedByStory,
    JSON.stringify(layout),
  );
}

export async function checkShortCaptions(page, film, sample, mode, context) {
  const { width } = page.viewportSize();
  const changed = film.samples.filter(
    (s) => s.cluster_malignant !== s.malignant,
  ).length;
  const countsAt = (t) => {
    const threshold =
      Math.round(100 * frameAt(t, film.model_names.length).threshold) / 100;
    return { threshold, ...descriptiveCounts(film.samples, threshold) };
  };
  const pictured = countsAt(config.film.chapters.at(-1).still);
  const times =
    mode === "static" ? [0] : config.film.chapters.map((c) => c.still);
  if (mode === "scene") times.push(22.25, 23.35);
  for (const t of times) {
    if (mode !== "static") {
      await page.evaluate((time) => window.__film.seek(time), t);
      assert.equal(await page.locator("#film").getAttribute("data-tier"), mode);
    }
    const bounds = await captionBounds(page);
    assert.ok(
      bounds.scroll <= 1 && bounds.fullScreen && bounds.noticeClearance >= 0,
      context + " at " + t + " s " + JSON.stringify(bounds),
    );
    assert.deepEqual(bounds.clipped, [], context + " at " + t + " s");
    assert.ok(
      bounds.font >= (width === 320 ? 13.6 : 14.08) - 0.01,
      "Reduced caption size",
    );
    assert.equal(
      await page.locator(".film-copy .study-note").innerText(),
      "Study project, not for medical use",
    );
    const cue = await page.locator(".film-cue:visible").innerText();
    assert.ok(
      (await page.locator(".film-cue:visible p").innerText()).trim().length > 0,
    );
    const chapter = frameAt(t, film.model_names.length).chapter;
    if (chapter === 0) assert.match(cue, /slide per model vote/i);
    if (chapter === 4) {
      const unanimous = film.samples.filter((row) =>
        row.votes.every((v) => v === row.votes[0]),
      ).length;
      assert.ok(cue.includes(unanimous + " of " + film.samples.length));
    }
    if (chapter === 3) {
      assert.ok(
        cue.includes(String(changed)) &&
          /rings/i.test(cue) &&
          /filled centres/i.test(cue),
      );
    }
    if (t >= 21) {
      const { threshold, missed, falseAlarms } =
        mode === "scene" ? countsAt(t) : pictured;
      assert.ok(cue.includes(threshold.toFixed(2)));
      assert.match(
        cue,
        new RegExp(
          "recorded malignant(?:,| and) predicted benign: " + missed + "\\.",
          "i",
        ),
      );
      assert.match(
        cue,
        new RegExp(
          "recorded benign(?:,| and) predicted malignant: " +
            falseAlarms +
            "\\.",
          "i",
        ),
      );
    }
  }
  await checkReading(page, pictured, sample, changed, mode);
}
