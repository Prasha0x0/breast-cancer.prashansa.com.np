import { checkVoteTexture } from "./check-vote-texture.mjs";
import { checkFeaturedSample } from "./check-featured-sample.mjs";
import { featuredRow } from "../src/lib/illustration.ts";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { checkModelLoading } from "./check-model-loading.mjs";
import { checkPlate } from "./check-plate.mjs";
import sharp from "sharp";
import { PDFDocument } from "pdf-lib";
import { withBrowser, routes } from "./preview.mjs";
const read = async (name) =>
  JSON.parse(await readFile("../results/" + name + ".json"));
const [scores, thresholds, costs, summary, film, rule] = await Promise.all(
  ["oof", "thresholds", "costs", "summary", "film", "fixed-rule"].map(read),
);
const pdf = await PDFDocument.load(
  await readFile("dist/paper/breast-cancer.pdf"),
);
assert.ok(pdf.getPageCount() >= 2 && pdf.getPageCount() <= 6);
const csv = (await readFile("dist/votes.csv", "utf8")).trim().split("\n");
assert.deepEqual(csv.shift().split(",").slice(2), film.model_names);
assert.equal(csv.length, film.samples.length);
const byId = new Map(film.samples.map((row) => [row.id, row]));
let previous = -1;
for (const line of csv) {
  const [id, recorded, ...votes] = line.split(",").map(Number),
    sample = byId.get(id);
  assert.deepEqual(votes, sample.votes);
  assert.equal(recorded, sample.malignant);
  byId.delete(id);
  const count = votes.reduce((a, b) => a + b, 0),
    minority = Math.min(count, votes.length - count);
  assert.ok(minority >= previous);
  previous = minority;
}
assert.equal(byId.size, 0);
await withBrowser(
  async (origin, browser) => {
    const page = await browser.newPage();
    const issues = [];
    page.on("request", (request) => {
      if (new URL(request.url()).origin !== origin) issues.push("External resource request");
    });
    page.on("pageerror", (error) => issues.push(error.message));
    await page.addInitScript(() =>
      document.addEventListener("securitypolicyviolation", (e) =>
        console.error(e.violatedDirective),
      ),
    );
    page.on("console", (m) => {
      if (m.type() === "error" && !m.text().includes("404 (Not Found)"))
        issues.push(m.text());
    });
    for (const route of routes) {
      await page.goto(origin + route);
      assert.match(
        await page.locator(".study-note").innerText(),
        /Study project, not for medical use/,
      );
      if (route === "/about/") {
        const sample = film.samples.find(r => r.id === featuredRow);
        const diagram = page.locator(".illustration");
        assert.match(await diagram.locator("figcaption").innerText(), new RegExp("Dataset row " + sample.id));
        assert.deepEqual(await diagram.locator(".value").allTextContents(), [
          String(sample.mean_concavity), String(sample.mean_radius), sample.malignant ? "malignant" : "benign",
        ]);
        const viewport = page.viewportSize();
        for (const width of [1440, 320]) {
          await page.setViewportSize({width, height:900});
          const bounds = await diagram.boundingBox();
          const heading = await page.getByRole("heading", {name:"Reading the illustrations"}).boundingBox();
          assert.ok(width === 320 ? bounds.y > heading.y + heading.height : bounds.x >= heading.x + heading.width);
          assert.ok(await diagram.locator("svg").evaluate(svg => {
            const plot = svg.getBoundingClientRect();
            return [...svg.querySelectorAll("text")].every(el => {
              const box = el.getBoundingClientRect();
              return box.right <= plot.right && box.height >= 13;
            });
          }));
        }
        await page.setViewportSize(viewport);
      }
    }
    await checkVoteTexture(browser, origin, film);
    await checkFeaturedSample(browser, origin, film);
    await checkModelLoading(browser, origin, rule.model);
    await page.goto(origin + "/lab/");
    assert.equal(
      await page.locator(".score-chart .dot").count(),
      summary.training,
    );
    const model = page.locator("#model"),
      threshold = page.locator("#threshold");
    await page.waitForFunction(
      () => !document.querySelector("#threshold").disabled,
    );
    assert.equal(
      await model.locator("option").count(),
      Object.keys(scores.models).length,
    );
    async function compare(row) {
      for (const key of ["fn", "fp", "tp", "tn"])
        assert.equal(
          await page.locator('[data-count="' + key + '"]').innerText(),
          String(row[key]),
        );
      assert.equal(
        await threshold.getAttribute("aria-valuetext"),
        row.threshold.toFixed(2),
      );
      assert.equal(
        await page.locator("[data-far]").innerText(),
        (row.false_alarm_rate * 100).toFixed(1) + "%",
      );
      assert.equal(
        await page.locator("[data-recall]").innerText(),
        (row.recall * 100).toFixed(1) + "%",
      );
    }
    await compare(rule.training);
    for (const name of Object.keys(scores.models)) {
      await model.selectOption({ label: name });
      await page.waitForFunction(
        () => !document.querySelector("#threshold").disabled,
      );
      await threshold.focus();
      await threshold.press("Home");
      await compare(thresholds[name][0]);
      await threshold.press("ArrowRight");
      await compare(thresholds[name][1]);
      await threshold.press("End");
      await compare(thresholds[name].at(-1));
      const weight = page.locator("#weight");
      await weight.focus();
      await weight.press("Home");
      await weight.press("ArrowRight");
      await compare(
        thresholds[name].find((r) => r.threshold === costs[name][1].threshold),
      );
      assert.equal(
        await page.locator(".score-chart .dot").first().getAttribute("cx"),
        String(12 + 596 * scores.models[name].mean[0]),
      );
    }
    await page.locator("details[data-samples] summary").click();
    await page.locator("[data-score-rows] tr").first().waitFor();
    assert.equal(
      await page.locator("[data-score-rows] tr").count(),
      summary.training,
    );
    const alternate = Object.keys(scores.models).find((name) => name !== rule.model);
    await model.selectOption({ label: alternate });
    await page.waitForFunction(() => !document.querySelector("#threshold").disabled);
    await page.locator("#weight").press("End");
    const lastWeight = String(costs[alternate].at(-1).weight);
    await threshold.press("End");
    await page.locator('a[href="/paper/#held-out"]').filter({ visible: true }).click();
    await page.waitForURL("**/paper/#held-out");
    await page.goBack();
    async function checkRestoredLab() {
      await page.waitForFunction(() => !document.querySelector("#threshold").disabled);
      assert.equal(await model.locator("option:checked").textContent(), alternate);
      assert.equal(await page.locator("#weight").inputValue(), lastWeight);
      await compare(thresholds[alternate].at(-1));
      const row = thresholds[alternate][20];
      const rate = page.locator("[data-rate-rows] tr").nth(20).locator("td").first();
      assert.equal(await rate.textContent(), (row.false_alarm_rate * 100).toFixed(1) + "%");
    }
    await checkRestoredLab();
    await page.reload();
    await checkRestoredLab();

    await page.goto(origin + "/");
    // This test browser advertises SwiftShader. Default playback uses chapter stills.
    await page.waitForFunction(() => document.querySelector("#film").dataset.tier === "stills");
    await page.waitForFunction(() => Number(document.querySelector("#film-time").value) > .1);
    await page.getByRole("button", { name: "Pause film", exact: true }).click();
    await page.locator("#film-time").fill("22.8");
    assert.match(await page.locator(".film-cue:visible p").innerText(), /At the pictured threshold/);
    await page.goto(origin + "/?film=19");
    await page.waitForFunction(() => window.__film);
    assert.equal(
      await page.locator("#film").getAttribute("data-tier"),
      "scene",
    );
    await page.evaluate(() => window.__film.seek(22.8));
    const cue = await page.locator(".film-cue:visible p").innerText();
    assert.match(cue, new RegExp(summary.samples + " descriptive samples"));
    const t = Number(cue.match(/threshold (\d\.\d\d)/)[1]);
    assert.equal(t, 0.51);
    const missed = film.samples.filter(
      (r) => r.malignant && r.probability < t,
    ).length;
    assert.ok(
      cue.includes("Recorded malignant, predicted benign: " + missed + "."),
    );
    const falsePositives = film.samples.filter(
      (r) => !r.malignant && r.probability >= t,
    ).length;
    assert.ok(cue.includes("Recorded benign, predicted malignant: " + falsePositives + "."));
    await page.evaluate(() => window.__film.seek(12.7));
    const changed = film.samples.filter((r) => r.cluster_malignant !== r.malignant).length;
    assert.match(await page.locator(".film-cue:visible p").innerText(), new RegExp("marks " + changed + " samples"));
    // Exercise the actual module worker on software WebGL as well as the
    // ordinary software fallback. Only this preview requests a software draw.
    const bundle = (await readdir("dist/_astro")).find(name=>/^render\.worker-[\w-]+\.js$/.test(name));
    assert(bundle, "Missing render worker");
    const workerReplies = await page.evaluate(async bundle => {
      const worker = new Worker("/_astro/"+bundle,{type:"module"});
      const canvas = new OffscreenCanvas(480,270);
      const view = {width:960,height:540,pixelRatio:.5,detail:.5,seconds:0};
      const send = (message,transfer=[]) => new Promise((resolve,reject) => {
        const timer = setTimeout(()=>reject(Error("Timed out waiting for the render worker")),15000);
        worker.onerror=e=>{clearTimeout(timer);reject(Error(e.message))};
        worker.onmessage=({data})=>{clearTimeout(timer);resolve(data)};
        worker.postMessage(message,transfer);
      });
      try {
        const ready = await send({type:"start",surface:canvas,softwarePreview:true,view},[canvas]);
        const fused = await send({type:"frame",view:{...view,seconds:19.65}});
        const threshold = await send({type:"frame",view:{...view,seconds:22.8}});
        return [ready,fused,threshold];
      } finally {worker.terminate()}
    },bundle);
    assert.deepEqual(workerReplies.map(r=>r.type),["ready","drawn","drawn"]);
    assert.equal(workerReplies[2].body,cue);
    await page.goto(origin+"/?film=0&quality=low");
    await page.waitForFunction(()=>window.__film);
    for (const time of [0,8.1,19.65]) {
      await page.evaluate(time=>window.__film.seek(time),time);
      assert.equal(await page.locator("#film").getAttribute("data-tier"),"scene");
      const clip = await page.screenshot({clip:{x:650,y:140,width:500,height:380}});
      const stats = await sharp(clip).stats();
      assert.ok(stats.channels[1].stdev > 6, "Expected visible stains at "+time);
    }
    // Start the reduced-motion visit with no saved film pause.
    await page.evaluate(() => localStorage.removeItem("breast-cancer-film"));
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(origin + "/");
    await page.waitForFunction(() => Number(document.querySelector("#film-time").value) > .1);
    assert.equal(await page.locator("[data-play]").getAttribute("aria-label"), "Pause film");
    await page.getByRole("button", {name:"Page motion: reduced. Pause film"}).click();
    assert.equal(await page.locator("[data-play]").getAttribute("aria-label"), "Play film");
    await page.reload();
    await page.waitForFunction(() => document.querySelector("[data-play]").getAttribute("aria-label") === "Play film");
    await page.locator("#threshold").scrollIntoViewIfNeeded();
    await page.waitForFunction(() => !document.querySelector("#threshold").disabled);
    await page.locator("#threshold").focus();
    await page.locator("#threshold").press("End");
    assert.equal(
      await page.locator('[data-count="fp"]').innerText(),
      String(thresholds[rule.model].at(-1).fp),
    );
    await checkPlate(page, origin, film, csv.map(line=>Number(line.split(",")[0])));
    assert.deepEqual(issues, []);
  },
  ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
);
await withBrowser(async (origin,browser) => {
  const page=await browser.newPage({viewport:{width:320,height:695},reducedMotion:"reduce"});
  await page.goto(origin+"/");
  assert(await page.evaluate(()=>document.createElement("canvas").getContext("webgl2") === null));
  await page.waitForSelector('#film[data-tier="stills"]');
  await page.waitForFunction(()=>Number(document.querySelector("#film-time").value)>.1);
  await page.locator("[data-play]").focus();
  await page.keyboard.press("Enter");
  const held=await page.locator("#film-time").inputValue();
  await page.waitForTimeout(200);
  assert.equal(await page.locator("#film-time").inputValue(),held);
  await page.locator("#film-time").fill("19.6");
  assert.equal(await page.locator(".film-cue:visible h2").innerText(), "All fourteen agree on "+summary.unanimous+" of "+film.samples.length+".");
  const asset=await page.locator(".film-stills img").nth(4).evaluate(async img=>{await img.decode();return img.currentSrc});
  assert(asset.endsWith("votes-portrait.webp"));
  const plain=await browser.newPage({javaScriptEnabled:false,viewport:{width:320,height:695}});
  await plain.goto(origin+"/");
  assert(await plain.locator(".film-poster img").evaluate(async img=>{await img.decode();return img.currentSrc.endsWith("slides-portrait.webp")}));
  assert(await plain.locator(".film-copy").getByRole("heading",{name:"Sample " + film.samples.find(r => r.id === featuredRow).id, exact: true}).isVisible());
  assert(!(await plain.getByRole("button", { name: "Pause film" }).isVisible()));
  const staticFilm = plain.locator(".static-film");
  assert(await staticFilm.isVisible());
  assert.match(await staticFilm.textContent(), /Opening still/);
  await plain.getByText("Read the film", { exact: true }).click();
  assert(await plain.getByRole("region", { name:"Film transcript" }).isVisible());
  await plain.goto(origin + "/lab/");
  const staticResult = plain.locator('.instrument noscript a[href="/paper/#held-out"]');
  assert(await staticResult.isVisible());
  await staticResult.click();
  assert(await plain.getByRole("heading", { name: "A rule chosen on training scores" }).isVisible());
},["--disable-webgl"]);
console.log(
  "Training models, chart coordinates, thresholds, costs, vote table, film, warnings and PDF checked.",
);
