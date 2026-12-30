import { threadedScene } from "../scene/threaded";
import { stillFormats } from "../scene/stills";
import { loopTime } from "../scene/timeline";
import { hardwareContext, lowPixelRatio } from "../scene/hardware";
import config from "../../site.config.mjs";

interface Scene {
  seek(seconds: number): void;
  resize(w: number, h: number): void;
  dispose(): void;
  setTheme?(dark: boolean): void;
  setQuality?(q: { pixelRatio: number; detail: number }): void;
}
declare global {
  interface Window {
    __film?: { seek(seconds: number): Promise<void> };
  }
}
const root = document.querySelector<HTMLElement>("#film")!;
const art = root.querySelector<HTMLElement>(".film-art")!;
const stills = art.querySelector<HTMLElement>(".film-stills")!;
const button = root.querySelector<HTMLButtonElement>("[data-play]")!;
const range = root.querySelector<HTMLInputElement>("input")!;
button.disabled = false;
range.disabled = false;
button.hidden = false;
range.closest<HTMLElement>(".scrub")!.hidden = false;
const label = root.querySelector("output")!;
const cues = [...root.querySelectorAll<HTMLElement>(".film-cue")];
const { duration, chapters } = config.film;
const parameter = new URLSearchParams(location.search).get("film");
const capture =
  parameter !== null &&
  parameter.trim() !== "" &&
  Number.isFinite(Number(parameter));
const key = config.slug + "-film";
function saved(k: string) {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}
let held = capture,
  paused = saved(key) === "paused",
  globalPause = saved(config.slug + "-still") === "1";
let time = capture ? loopTime(Number(parameter)) : config.film.opening.start,
  visible = false,
  ready = false,
  left = false;
let fallback = parameter === "stills",
  building = false,
  generation = 0;
let canvas: HTMLCanvasElement | undefined, scene: Scene | undefined;
let raf = 0,
  stillTimer = 0,
  previous = 0,
  lastDraw = 0,
  releaseTimer = 0,
  samples = 0,
  sampleTotal = 0,
  tier =
    capture && new URLSearchParams(location.search).get("quality") === "low"
      ? 2
      : 0;
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const scheme = matchMedia("(prefers-color-scheme:dark)");
const dark = () =>
  document.documentElement.dataset.theme
    ? document.documentElement.dataset.theme === "dark"
    : scheme.matches;
const active = () => ready && visible && !left && !document.hidden;
const playing = () => !paused && !held && !globalPause;
let current = -1;

const stillImages: HTMLImageElement[] = [];
let lastBlend = "",
  previousControlTime = -1;
function loadStill(index: number) {
  const placeholder = stillImages[index];
  if (index === 0 || placeholder.hasAttribute("src")) return;
  // Assemble the responsive sources before connecting the image. The browser
  // selects a single candidate, even at the narrow layout boundaries.
  const picture = document.createElement("picture");
  const path = "/film/" + chapters[index].id + "-";
  for (const format of stillFormats) {
    const source = document.createElement("source");
    source.media = format.media;
    source.srcset = path + format.suffix + ".webp";
    picture.append(source);
  }
  const img = new Image();
  img.alt = "";
  img.decoding = "async";
  picture.append(img);
  img.src = path + "wide.webp";
  placeholder.replaceWith(picture);
  stillImages[index] = img;
}
function updateCopy() {
  const i = chapters.findLastIndex((c) => time >= c.start);
  if (current !== i) {
    current = i;
    cues.forEach((cue, j) => (cue.hidden = j !== i));
    label.textContent = chapters[i].label;
  }
  if (stillImages.length) {
    const next = (i + 1) % chapters.length;
    const end = next === 0 ? duration : chapters[next].start;
    const blend = reduced.matches ? 0 : Math.max(0, 1 - (end - time) / 0.35);
    loadStill(i);
    if (end - time < 1) loadStill(next);
    const blendKey = i + "/" + blend.toFixed(3);
    if (lastBlend !== blendKey) {
      lastBlend = blendKey;
      for (const [j, img] of stillImages.entries()) {
        const opacity =
          j === 0
            ? 0
            : j === i
              ? next === 0
                ? 1 - blend
                : 1
              : j === next
                ? blend
                : 0;
        img.style.opacity = String(opacity);
        img.style.zIndex = j === next ? "2" : "1";
      }
    }
  }
  if (!playing() || Math.abs(time - previousControlTime) >= 0.1) {
    previousControlTime = time;
    range.value = String(time);
    range.setAttribute(
      "aria-valuetext",
      time.toFixed(1) + " seconds, " + chapters[i].label,
    );
  }
}
function release() {
  generation++;
  const old = scene;
  scene = undefined;
  const oldCanvas = canvas;
  canvas = undefined;
  oldCanvas?.remove();
  try {
    old?.dispose();
  } catch {
    /* The context may already be lost. */
  }
  const gl =
    oldCanvas && !oldCanvas.hasAttribute("data-transferred")
      ? oldCanvas.getContext("webgl2")
      : null;
  if (gl && !gl.isContextLost())
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  delete root.dataset.tier;
  if (!fallback) delete window.__film;
}
function useStills() {
  fallback = true;
  const note = cues.at(-1)?.querySelector("p");
  if (note?.dataset.static) note.textContent = note.dataset.static;
  if (!stillImages.length) {
    const fragment = document.createDocumentFragment();
    for (let i=0; i<chapters.length; i++) {
      const img = new Image();
      img.alt = "";
      img.decoding = "async";
      stillImages.push(img);
      fragment.append(img);
    }
    stills.append(fragment);
  }
  release();
  root.dataset.tier = "stills";
  updateCopy();
}
function draw() {
  try {
    scene?.seek(time);
  } catch {
    useStills();
  }
  updateCopy();
}
function configure() {
  if (!scene) return;
  try {
    scene.setQuality?.({
      pixelRatio:
        tier === 0 ? Math.min(1.5, devicePixelRatio) : tier === 1 ? 0.8 : lowPixelRatio,
      detail: tier < 2 ? 1 : 0.5,
    });
    scene.resize(art.clientWidth || 1, art.clientHeight || 1);
    scene.setTheme?.(dark());
    draw();
  } catch {
    useStills();
  }
}
async function build() {
  const ticket = generation;
  building = true;
  const fresh = document.createElement("canvas");
  if (
    capture &&
    new URLSearchParams(location.search).get("framing") === "specimen"
  )
    fresh.dataset.framing = "specimen";
  let replacement: Scene | undefined;
  try {
    if (
      !capture &&
      typeof fresh.transferControlToOffscreen === "function" &&
      typeof Worker !== "undefined"
    ) {
      fresh.setAttribute("data-transferred", "");
      replacement = await threadedScene(
        fresh,
        art.clientWidth,
        art.clientHeight,
        (body) => {
          const note = cues.at(-1)?.querySelector("p");
          if (note && note.textContent !== body) note.textContent = body;
        },
        () => {
          if (canvas === fresh) {
            useStills();
            sync();
          }
        },
      );
    } else {
      if (!capture && !hardwareContext(fresh))
        throw new Error("Use chapter stills");
      const api = await import("../scene/scene");
      const data = await api.loadData();
      if (ticket !== generation || !active()) return;
      art.append(fresh);
      replacement = api.createScene(fresh, data);
    }
    if (ticket !== generation || !active()) return;
    scene = replacement;
    replacement = undefined;
    canvas = fresh;
    art.append(fresh);
    fresh.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      if (canvas === fresh) {
        useStills();
        sync();
      }
    });
    root.dataset.tier = "scene";
    configure();
  } catch {
    if (ticket === generation) useStills();
  } finally {
    if (replacement) replacement.dispose();
    if (canvas !== fresh) fresh.remove();
    building = false;
    sync();
  }
}
function requestTick() {
  if (fallback) {
    // During a chapter dwell only the transport moves. Wake more often for
    // the dissolve and land on its boundary even if a timer fires late.
    const end = chapters[current + 1]?.start ?? duration;
    const remaining = Math.max(0, (end - time) * 1000);
    const dwell = remaining - (reduced.matches ? 0 : 350);
    const delay = dwell > 0 ? Math.min(250, dwell) : Math.min(80, remaining);
    if (!previous) previous = performance.now();
    stillTimer = window.setTimeout(() => {
      stillTimer = 0;
      animate(performance.now());
    }, Math.max(1, delay));
  } else raf = requestAnimationFrame(animate);
}
function animate(now: number) {
  raf = 0;
  if (!active() || !playing()) return;
  const dt = previous ? now - previous : 0;
  time = loopTime(time + (fallback ? dt : Math.min(100, dt)) / 1000);
  previous = now;
  if (scene && dt > 0 && !capture) {
    samples++;
    sampleTotal += dt;
    if (samples >= 50) {
      if (sampleTotal / samples > 30) {
        tier++;
        if (tier >= 4) useStills();
        else configure();
      }
      samples = 0;
      sampleTotal = 0;
    }
  }
  if (fallback || now - lastDraw >= (tier < 3 ? 1000 / 30 - 1 : 1000 / 24 - 1)) {
    draw();
    lastDraw = now;
  }
  requestTick();
}
function sync() {
  const action = playing() ? "Pause" : "Play";
  button.textContent = action;
  button.setAttribute("aria-label", action + " film");
  if (!active() || !playing()) {
    clearTimeout(stillTimer);
    stillTimer = 0;
    cancelAnimationFrame(raf);
    raf = 0;
    previous = 0;
  }
  if (!active()) return;
  if (fallback) {
    if (!stills.childElementCount) useStills();
    root.dataset.tier = "stills";
  }
  if (!fallback && !scene && !building) {
    void build();
    return;
  }
  if ((scene || fallback) && playing() && !raf && !stillTimer) requestTick();
  if (parameter !== null && (scene || fallback))
    window.__film = {
      async seek(seconds) {
        if (!Number.isFinite(seconds)) throw Error("Expected finite seconds");
        held = true;
        time = loopTime(seconds);
        sync();
        draw();
        if (fallback)
          await Promise.all(
            Array.from(stills.querySelectorAll("img"))
              .filter((img) => Number(img.style.opacity) > 0)
              .map((img) => img.decode()),
          );
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => resolve()),
        );
      },
    };
}
function toggle() {
  const play = !playing();
  paused = !play;
  held = false;
  if (play && globalPause)
    document.querySelector<HTMLButtonElement>("#still-toggle")?.click();
  try {
    if (paused) localStorage.setItem(key, "paused");
    else localStorage.removeItem(key);
  } catch {}
  sync();
  document.dispatchEvent(
    new CustomEvent("site:film-pause", { detail: paused }),
  );
}
const transcript = root.querySelector<HTMLDetailsElement>(".transcript")!;
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && transcript.open) {
    transcript.open = false;
    transcript.querySelector("summary")?.focus();
  }
});
const mast = document.querySelector<HTMLElement>("[data-film-header]");
if (mast) {
  // The opening mast scrolls away with the film. The reading mast returns
  // after the entire transport has left the viewport.
  const edge = new IntersectionObserver(
    ([entry]) => {
      mast.toggleAttribute("data-past", entry.boundingClientRect.bottom <= 0);
    },
    { threshold: [0, 0.001] },
  );
  edge.observe(root);
}
button.addEventListener("click", toggle);
document.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const pageFocus =
    e.target === document.body || e.target === document.documentElement;
  if (pageFocus && !visible) return;
  if (
    !pageFocus &&
    (!(e.target instanceof Element) || !root.contains(e.target))
  )
    return;
  if (
    e.repeat ||
    e.target instanceof HTMLInputElement ||
    (!pageFocus && e.target !== root && e.key === " ")
  )
    return;
  if (e.key === " " || e.key.toLowerCase() === "k") {
    e.preventDefault();
    toggle();
  }
});
range.addEventListener("input", () => {
  time = Math.min(duration - 0.001, range.valueAsNumber);
  previous = 0;
  draw();
});
for (const mark of root.querySelectorAll<HTMLElement>(".marks span"))
  mark.style.left = (Number(mark.dataset.time) / duration) * 100 + "%";
new ResizeObserver(configure).observe(art);
new MutationObserver(configure).observe(document.documentElement, {
  attributes: true,
  attributeFilter: ["data-theme"],
});
reduced.addEventListener("change", sync);
scheme.addEventListener("change", configure);
document.addEventListener("site:still", () => {
  globalPause = saved(config.slug + "-still") === "1";
  sync();
});
document.addEventListener("visibilitychange", sync);
new IntersectionObserver(
  (entries) => {
    visible = entries.at(-1)!.intersectionRatio > 0;
    clearTimeout(releaseTimer);
    if (!visible) releaseTimer = window.setTimeout(release, 10000);
    sync();
  },
  { threshold: [0, 0.001] },
).observe(art);
window.addEventListener("pagehide", () => {
  left = true;
  release();
  sync();
});
window.addEventListener("pageshow", () => {
  left = false;
  sync();
});
function afterLoad() {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const start = () => {
        ready = true;
        sync();
      };
      if (window.requestIdleCallback)
        window.requestIdleCallback(start, { timeout: 1200 });
      else setTimeout(start, 40);
    }),
  );
}
if (document.readyState === "complete") afterLoad();
else window.addEventListener("load", afterLoad, { once: true });
sync();
