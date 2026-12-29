import { hardwareContext } from "./hardware";
import type { createField } from "./render";
import { filmCaptions } from "./captions";
import type { ViewState } from "./threaded";

type Request =
  | { type: "start"; surface: OffscreenCanvas; view: ViewState; softwarePreview?: boolean }
  | { type: "frame"; view: ViewState };
let scene: ReturnType<typeof createField>, previous: ViewState | undefined;
let body = "",
  sentBody = "";
self.addEventListener("message", async ({ data }: MessageEvent<Request>) => {
  try {
    if (data.type === "start") {
      if (!data.softwarePreview && !hardwareContext(data.surface)) throw new Error("Use chapter stills");
      const [{ createField }, { default: film }] = await Promise.all([
        import("./render"),
        import("../data/film.json"),
      ]);
      const captions = filmCaptions(film);
      data.surface.addEventListener("webglcontextlost", () =>
        self.postMessage({ type: "failure" }),
      );
      scene = createField(data.surface, film, (frame) => {
        body = frame.chapter === 5 ? captions(frame).body : "";
      });
    }
    const v = data.view;
    if (
      !previous ||
      previous.pixelRatio !== v.pixelRatio ||
      previous.detail !== v.detail
    )
      scene.setQuality({
        pixelRatio: v.pixelRatio,
        detail: v.detail,
      });
    if (!previous || previous.width !== v.width || previous.height !== v.height)
      scene.resize(v.width, v.height);
    scene.seek(v.seconds);
    self.postMessage({
      type: data.type === "start" ? "ready" : "drawn",
      body: body !== sentBody ? body : undefined,
    });
    sentBody = body;
    previous = v;
  } catch {
    self.postMessage({ type: "failure" });
  }
});
