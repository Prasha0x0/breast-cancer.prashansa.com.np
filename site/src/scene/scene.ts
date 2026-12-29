import { createField } from "./render";
import { filmCaptions } from "./captions";
import type { FilmData } from "./timeline";
import "./scene.css";

export async function loadData(): Promise<FilmData> {
  return (await import("../data/film.json")).default;
}

export function createScene(canvas: HTMLCanvasElement, data: FilmData) {
  const parent = canvas.parentElement;
  const positioned = parent && getComputedStyle(parent).position === "static";
  if (positioned) parent.classList.add("microscope-viewport");
  const caption = document.createElement("div");
  caption.className = "microscope-caption";
  const title = document.createElement("strong"),
    note = document.createElement("span");
  caption.append(title, note);
  const finalCue = canvas
    .closest("#film")
    ?.querySelector<HTMLElement>(".film-cue:last-child p");
  if (!finalCue) canvas.after(caption);

  const captionAt = filmCaptions(data);
  const field = createField(canvas, data, (frame) => {
    const { title: heading, body } = captionAt(frame);
    if (finalCue) {
      if (frame.chapter === 5 && finalCue.textContent !== body)
        finalCue.textContent = body;
    } else {
      if (title.textContent !== heading) title.textContent = heading;
      if (note.textContent !== body) note.textContent = body;
    }
  }, canvas.dataset.framing === "specimen");
  let time = 0;
  const seek = (seconds: number) => {
    time = seconds;
    field.seek(seconds);
  };
  const resize = (w: number, h: number) => {
    field.resize(w, h);
    field.seek(time);
  };
  resize(
    canvas.clientWidth || canvas.width,
    canvas.clientHeight || canvas.height,
  );
  return {
    seek,
    resize,
    setQuality: field.setQuality,
    dispose() {
      field.dispose();
      caption.remove();
      if (finalCue) finalCue.textContent = finalCue.dataset.static ?? "";
      if (positioned) parent.classList.remove("microscope-viewport");
    },
  };
}
