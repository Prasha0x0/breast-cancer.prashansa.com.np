import assert from "node:assert/strict";
import { project } from "../src/scene/projection.ts";

export async function checkPlate(page, origin, film, order) {
  await page.goto(origin + "/#vote-atlas");
  const range = page.getByRole("slider", { name: "Inspect a column" });
  await page.locator(".inspection").scrollIntoViewIfNeeded();
  await range.waitFor();
  const observed = await page.evaluate(() => {
    const slider = document.querySelector("#plate-column");
    const paths = [...document.querySelectorAll(".vote-field g:has(.benign)")];
    const mark = document.querySelector(".pca-target");
    return Array.from({ length: Number(slider.max) }, (_, i) => {
      slider.value = String(i + 1);
      slider.dispatchEvent(new Event("input"));
      return {
        id: Number(document.querySelector("[data-id]").textContent),
        recorded: document.querySelector("[data-recorded]").textContent,
        votes: [...document.querySelectorAll("[data-vote]")].map((el) =>
          Number(el.dataset.vote),
        ),
        ink: paths.map((g, m) => {
          const benign = g
            .querySelector(".benign")
            .isPointInFill(new DOMPoint(i + 0.5, m * 10 + 3));
          const malignant = g
            .querySelector(".malignant")
            .isPointInFill(new DOMPoint(i + 0.5, m * 10 + 7));
          return Number(malignant) - Number(benign);
        }),
        pc: [...document.querySelectorAll(".pc-values dd")].map((el) =>
          Number(el.textContent),
        ),
        point: mark
          .getAttribute("transform")
          .match(/[-.\d]+/g)
          .map(Number),
        rule: document
          .querySelector("[data-column-rule]")
          .transform.baseVal.getItem(0).matrix.e,
      };
    });
  });
  const projected = film.samples.map((s) => project(...s.pc));
  const x = projected.map((p) => p.x),
    y = projected.map((p) => p.y);
  const xmin = Math.min(...x),
    xmax = Math.max(...x),
    ymin = Math.min(...y),
    ymax = Math.max(...y);
  const scale = Math.min(310 / (xmax - xmin), 198 / (ymax - ymin));
  const round = (n) => Math.round(n * 100) / 100 || 0;
  const byId = new Map(film.samples.map((s) => [s.id, s]));
  for (const [index, v] of observed.entries()) {
    const row = byId.get(order[index]);
    assert.equal(v.id, row.id);
    assert.equal(v.recorded, row.malignant ? "malignant" : "benign");
    assert.deepEqual(v.pc, row.pc.map(round));
    assert.deepEqual(v.votes, row.votes);
    assert.deepEqual(
      v.ink,
      row.votes.map((v) => (v ? 1 : -1)),
    );
    assert.equal(v.rule, index + 0.5);
    const p = project(...row.pc);
    assert.deepEqual(v.point, [
      round(180 + scale * (p.x - (xmax + xmin) / 2)),
      round(115 - scale * (p.y - (ymax + ymin) / 2)),
    ]);
  }
  await range.focus();
  await range.press("Home");
  await range.press("ArrowRight");
  assert.equal(await range.inputValue(), "2");
  const field = page.locator(".vote-field");
  await field.scrollIntoViewIfNeeded();
  const box = await field.boundingBox();
  await page.mouse.move(box.x + box.width * 0.75, box.y + box.height * 0.5);
  assert.equal(
    Number(await range.inputValue()),
    Math.floor(order.length * 0.75) + 1,
  );
  const wrong = film.samples.filter((s) =>
    s.votes.every((v) => v !== s.malignant),
  );
  const links = page.locator(".shared-errors [data-column]");
  assert.equal(await links.count(), wrong.length);
  for (const row of wrong) {
    await page
      .getByRole("link", { name: "Inspect sample " + row.id, exact: true })
      .click();
    assert.equal(Number(await page.locator("[data-id]").textContent()), row.id);
    assert.equal(
      await page.locator('[data-vote="' + (1 - row.malignant) + '"]').count(),
      film.model_names.length,
    );
  }
}
