import { readTrainingView, scorePoints, rocPath, type TrainingView } from "../lib/threshold";
function activate(root: HTMLElement) {
  const find = <T extends Element>(sel: string) => root.querySelector<T>(sel)!;
  const threshold = find<HTMLInputElement>("#threshold"),
    model = find<HTMLSelectElement>("#model"),
    weight = find<HTMLInputElement>("#weight");
  const status = find<HTMLElement>("[data-status]");
  const scoreTable = find<HTMLDetailsElement>("[data-samples]");
  let data: TrainingView,
    ticket = 0,
    timer = 0,
    byCost = false;
  const cache = new Map<string, TrainingView>();
  const loading = find<HTMLElement>("[data-loading]");
  const currentModel = find<HTMLElement>("[data-current-model]");
  let displayedURL = root.dataset.modelUrl!;
  const saved = history.state?.trainingExplorer;
  let pendingOption: HTMLOptionElement | undefined;
  const restore = model && saved && Array.from(model.options).some(
    (option) => option.value === saved.model,
  );
  if (model) model.disabled = false;
  function remember() {
    if (!model || threshold.disabled) return;
    history.replaceState(
      {
        ...history.state,
        trainingExplorer: {
          model: displayedURL,
          threshold: threshold.valueAsNumber,
          weight: weight.valueAsNumber,
          byCost,
        },
      },
      "",
    );
  }
  function update(announce = true) {
    const row = data.rows[threshold.valueAsNumber];
    threshold.setAttribute("aria-valuetext", row.threshold.toFixed(2));
    find("[data-value]").textContent = row.threshold.toFixed(2);
    root.querySelectorAll<HTMLElement>("[data-count]").forEach((el) => {
      el.textContent = String(
        row[el.dataset.count as "tp" | "fp" | "tn" | "fn"],
      );
    });
    if (model) {
      const line = find(".score-line");
      line.setAttribute("x1", String(12 + 596 * row.threshold));
      line.setAttribute("x2", line.getAttribute("x1")!);
      const dot = find("[data-roc-point]");
      dot.setAttribute("cx", String(44 + 250 * row.false_alarm_rate));
      dot.setAttribute("cy", String(153 - 135 * row.recall));
      find("[data-far]").textContent =
        (100 * row.false_alarm_rate).toFixed(1) + "%";
      find("[data-recall]").textContent = (100 * row.recall).toFixed(1) + "%";
    }
    clearTimeout(timer);
    if (announce)
      timer = window.setTimeout(() => {
        status.textContent =
          data.model +
          ", threshold " +
          row.threshold.toFixed(2) +
          ". Recorded malignant, predicted benign: " +
          row.fn +
          ". Recorded benign, predicted malignant: " +
          row.fp +
          ".";
      }, 450);
  }
  function costChoice(apply: boolean) {
    const c = data.costs.find((c) => c.weight === weight.valueAsNumber)!;
    find("[data-weight]").textContent = String(c.weight);
    find("[data-cost]").textContent =
      "At this weight, the smallest weighted count occurs at " +
      c.threshold.toFixed(2) +
      ".";
    if (apply)
      threshold.value = String(
        data.rows.findIndex((r) => r.threshold === c.threshold),
      );
  }
  function rateTable() {
    const body = find<HTMLTableSectionElement>("[data-rate-rows]");
    data.rows.forEach((r, i) => {
      body.rows[i].cells[1].textContent =
        (r.false_alarm_rate * 100).toFixed(1) + "%";
      body.rows[i].cells[2].textContent = (r.recall * 100).toFixed(1) + "%";
    });
  }
  function table() {
    if (!data || !scoreTable?.open) return;
    const body = find("[data-score-rows]"),
      fragment = document.createDocumentFragment();
    for (let i = 0; i < data.ids.length; i++) {
      const tr = document.createElement("tr");
      for (const value of [
        data.ids[i],
        data.malignant[i] ? "Malignant" : "Benign",
        data.mean[i].toFixed(4),
        data.sd[i].toFixed(4),
      ]) {
        const cell = tr.insertCell();
        cell.textContent = String(value);
      }
      fragment.append(tr);
    }
    body.replaceChildren(fragment);
  }
  async function load(url: string, restoreSettings = false) {
    const request = ++ticket;
    threshold.disabled = true;
    if (weight) weight.disabled = true;
    clearTimeout(timer);
    status.textContent = "";
    pendingOption?.removeAttribute("label");
    pendingOption = model ? Array.from(model.options).find(o => o.value === url) : undefined;
    const requestedName = pendingOption?.text ?? currentModel.textContent!;
    if (model && pendingOption) {
      model.value = url;
      pendingOption.label = "Loading " + requestedName + "…";
    }
    loading.textContent = "Loading " + requestedName + " scores. Showing " + currentModel.textContent + ".";

    try {
      let value = cache.get(url);
      if (!value) {
        const response = await fetch(url);
        if (!response.ok) throw Error();
        value = readTrainingView(await response.json(), requestedName, Number(root.dataset.samplesCount),
          Number(threshold.max) + 1, Number(root.dataset.weightsCount));
        cache.set(url, value);
      }
      if (ticket !== request) return;
      data = value;
      displayedURL = url;
      currentModel.textContent = value.model;
      loading.textContent = "";
      if (restoreSettings) {
        if (Number.isInteger(saved.threshold)) threshold.value = String(saved.threshold);
        if (Number.isInteger(saved.weight)) weight.value = String(saved.weight);
        byCost = saved.byCost === true;
      }
      if (model) {
        const coords = scorePoints(data);
        root.querySelectorAll(".score-chart .dot").forEach((dot, i) => {
          dot.setAttribute("cx", String(coords[i].x));
          dot.setAttribute("cy", String(coords[i].y));
        });
        find("[data-roc]").setAttribute("d", rocPath(data.rows));
        find("[data-download]").setAttribute("href", url);
        find("[data-download-model]").textContent = value.model;
        if (request > 1 || url !== root.dataset.modelUrl) rateTable();
        costChoice(request > 1 && byCost);
        table();
        weight.disabled = false;
      }

      threshold.disabled = false;
      update(request > 1);
      if (request > 1) remember();
    } catch {
      if (ticket !== request) return;
      if (model) {
        model.value = displayedURL;
      }
      if (data) {
        threshold.disabled = false;
        if (weight) weight.disabled = false;
      }
      loading.textContent = "Could not load " + requestedName + " scores. Showing " +
        currentModel.textContent + ". Reload to try again.";
    } finally {
      if (ticket === request) pendingOption?.removeAttribute("label");
    }
  }
  threshold.addEventListener("input", () => {
    byCost = false;
    update();
  });
  weight?.addEventListener("input", () => {
    byCost = true;
    costChoice(true);
    update();
  });
  if (model) {
    model.addEventListener("change", () => void load(model.value));
    threshold.addEventListener("change", remember);
    weight.addEventListener("change", remember);
  }
  scoreTable?.addEventListener("toggle", table);
  void load(restore ? saved.model : displayedURL, Boolean(restore));
}
for (const explorer of document.querySelectorAll<HTMLElement>(
  "[data-explorer]",
)) {
  if (explorer.dataset.mini !== "true") {
    activate(explorer);
    continue;
  }
  const nearby = new IntersectionObserver(
    ([entry]) => {
      if (entry.isIntersecting) {
        nearby.disconnect();
        activate(explorer);
      }
    },
    { rootMargin: "900px 0px" },
  );
  nearby.observe(explorer);
}
