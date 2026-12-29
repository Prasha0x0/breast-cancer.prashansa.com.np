import assert from "node:assert/strict";

// Hold individual responses so the checks also cover the interval between
// choosing a model and receiving it, independently of the machine's speed.
export async function checkModelLoading(browser, origin, start) {
  const page = await browser.newPage();
  const select = page.locator("#model");
  const status = page.locator("[data-loading]");
  const ready = () => page.waitForFunction(() => !document.querySelector("#threshold").disabled);
  const current = () => page.locator("[data-current-model]").innerText();
  const evidence = () => page.evaluate(() => [
    document.querySelector("[data-current-model]").textContent,
    document.querySelector(".score-chart").innerHTML,
    ...Array.from(document.querySelectorAll("[data-count], [data-value], [data-cost], [data-recall], [data-far]"), el => el.textContent),
    document.querySelector("[data-roc]").getAttribute("d"),
    document.querySelector("[data-score-rows]").innerHTML,
    document.querySelector("[data-rate-rows]").innerHTML,
    document.querySelector("[data-download]").outerHTML,
  ]);
  const held = new Map();
  await page.route("**/scores/*.json", async request => {
    const key = new URL(request.request().url()).pathname;
    const gate = held.get(key);
    if (!gate) return request.continue();
    held.delete(key);
    gate.resolve(request);
  });
  async function intercept(name) {
    const url = await select.getByRole("option", { name, exact: true }).getAttribute("value");
    const route = Promise.withResolvers();
    held.set(url, route);
    return { url, route: route.promise };
  }
  try {
    await page.goto(origin + "/lab/");
    await ready();
    await page.locator("[data-samples] summary").click();
    await page.locator("[data-score-rows] tr").first().waitFor();
    const initial = await evidence();
    await select.focus();
    const delayed = await intercept("Logistic Regression");
    await select.selectOption(delayed.url);
    const first = await delayed.route;
    await page.waitForTimeout(650);
    assert.match(await status.innerText(), /Loading Logistic Regression/);
    assert.equal(await current(), start);
    assert.deepEqual(await evidence(), initial);
    assert(await select.evaluate(el => el === document.activeElement));
    const failed = await intercept("KNN");
    await select.selectOption(failed.url);
    await (await failed.route).fulfill({status: 503, body: ""});
    await ready();
    assert.match(await status.innerText(), /Could not load KNN/);
    assert.deepEqual(await evidence(), initial);
    assert.equal(await select.locator("option:checked").textContent(), start);

    const incomplete = await intercept("KNN");
    await select.selectOption(incomplete.url);
    await (await incomplete.route).fulfill({json:{model:"KNN", ids:[]}});
    await ready();
    assert.match(await status.innerText(), /Could not load KNN/);
    assert.deepEqual(await evidence(), initial);

    // A successful replacement must also survive a late response from the
    // first request, even if it arrives after the new evidence is visible.
    await select.selectOption(failed.url);
    await ready();
    assert.equal(await current(), "KNN");
    assert.equal(await page.locator("[data-download]").getAttribute("href"), failed.url);
    assert.equal(await page.locator("[data-download-model]").innerText(), "KNN");
    const replacement = await evidence();
    const [arrived] = await Promise.all([page.waitForResponse(origin + delayed.url), first.continue()]);
    await arrived.finished();
    await page.waitForTimeout(100);
    assert.deepEqual(await evidence(), replacement);
    assert.equal(await status.innerText(), "");
    assert(await select.evaluate(el => el === document.activeElement));

    // A restored slider value also belongs to the saved model. Keep the
    // initial HTML coherent while its replacement is still in flight.
    await page.locator("#threshold").press("End");
    const restoring = await intercept("KNN");
    await page.reload({ waitUntil: "domcontentloaded" });
    const restore = await restoring.route;
    assert.equal(await current(), start);
    assert.equal(await page.locator("#threshold").inputValue(),
      String(Math.round(Number(await page.locator("[data-value]").innerText()) * 100)));
    assert.match(await status.innerText(), /Loading KNN/);
    await restore.continue();
    await ready();
    assert.equal(await current(), "KNN");
    assert.equal(await page.locator("#threshold").inputValue(), "100");
  } finally {
    await page.close();
  }
}
