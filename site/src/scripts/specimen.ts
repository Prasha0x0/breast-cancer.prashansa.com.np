import type { Specimen } from "../lib/specimen";

const root = document.querySelector<HTMLElement>(".inspection")!;
function activate(root: HTMLElement) {
  const rows: Specimen[] = JSON.parse(root.dataset.specimens!);
  const input = root.querySelector<HTMLInputElement>("#plate-column")!;
  const plate = document.querySelector<SVGSVGElement>(".vote-field")!;
  const rule = plate.querySelector<SVGGElement>("[data-column-rule]")!;
  const votes = [...root.querySelectorAll<HTMLElement>("[data-vote]")];
  const pc = [...root.querySelectorAll<HTMLElement>(".pc-values dd")];
  const target = root.querySelector<SVGGElement>(".pca-target")!;
  const status = root.querySelector<HTMLElement>("[data-announcement]")!;
  const id = root.querySelector<HTMLElement>("[data-id]")!;
  const recorded = root.querySelector<HTMLElement>("[data-recorded]")!;
  const position = root.querySelector<HTMLOutputElement>("output")!;
  const benign = root.querySelector<HTMLElement>("[data-benign]")!;
  const malignant = root.querySelector<HTMLElement>("[data-malignant]")!;
  let current = -1,
    announcement = 0;
  function select(column: number, announce = false) {
    const index = Math.min(rows.length - 1, Math.max(0, column));
    if (current === index) return;
    current = index;
    const sample = rows[index];
    input.value = String(index + 1);
    position.value = index + 1 + " of " + rows.length;
    id.textContent = String(sample.id);
    recorded.textContent = sample.recorded ? "malignant" : "benign";
    let positive = 0;
    votes.forEach((mark, i) => {
      const vote = (sample.mask >> i) & 1;
      positive += vote;
      mark.dataset.vote = String(vote);
      mark.textContent = vote ? "malignant" : "benign";
    });
    benign.textContent = String(votes.length - positive);
    malignant.textContent = String(positive);
    sample.pc.forEach((value, i) => (pc[i].textContent = value.toFixed(2)));
    target.setAttribute("transform", `translate(${sample.x} ${sample.y})`);
    rule.setAttribute("transform", `translate(${index + 0.5} 0)`);
    const label = `Column ${index + 1}, sample ${sample.id}, recorded ${recorded.textContent}. ${benign.textContent} benign votes and ${positive} malignant votes.`;
    input.setAttribute("aria-valuetext", label);
    window.clearTimeout(announcement);
    if (announce)
      announcement = window.setTimeout(() => (status.textContent = label), 220);
  }
  function point(event: PointerEvent) {
    const rect = plate.getBoundingClientRect();
    select(
      Math.floor(((event.clientX - rect.left) / rect.width) * rows.length),
      event.pointerType !== "mouse",
    );
  }
  plate.addEventListener("pointerdown", point);
  plate.addEventListener("pointermove", (event) => {
    if (event.pointerType === "mouse" || event.buttons) point(event);
  });
  input.addEventListener("input", () => select(input.valueAsNumber - 1));
  for (const link of root.querySelectorAll<HTMLAnchorElement>(
    "[data-column]",
  )) {
    link.hidden = false;
    link.addEventListener("click", () =>
      select(Number(link.dataset.column), true),
    );
  }
  root.querySelector<HTMLElement>(".column-control")!.hidden = false;
  select(input.valueAsNumber - 1);
}
const nearby = new IntersectionObserver(
  ([entry]) => {
    if (entry.isIntersecting) {
      nearby.disconnect();
      activate(root);
    }
  },
  { rootMargin: "900px 0px" },
);
nearby.observe(root);
