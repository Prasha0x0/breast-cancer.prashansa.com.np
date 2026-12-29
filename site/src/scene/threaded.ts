export interface ViewState {
  seconds: number;
  width: number;
  height: number;
  pixelRatio: number;
  detail: number;
}

type Reply = { type: "ready" | "drawn" | "failure"; body?: string };

// Keep one render in flight. If several slider or resize events arrive together,
// draw the newest state as soon as the renderer finishes its current frame.
export async function threadedScene(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  caption: (body: string) => void,
  failed: () => void,
) {
  const renderer = new Worker(new URL("./render.worker.ts", import.meta.url), {
    type: "module",
  });
  const surface = canvas.transferControlToOffscreen();
  const view: ViewState = {
    seconds: 0,
    width,
    height,
    pixelRatio: 1,
    detail: 1,
  };
  let drawing = false,
    pending = false,
    ready = false,
    closed = false;
  function send() {
    if (closed) return;
    if (drawing || !ready) {
      pending = true;
      return;
    }
    pending = false;
    drawing = true;
    renderer.postMessage({ type: "frame", view });
  }
  function dispose() {
    closed = true;
    renderer.terminate();
  }
  await new Promise<void>((resolve, reject) => {
    const fail = () => {
      dispose();
      if (ready) failed();
      else reject(new Error("Film renderer unavailable"));
    };
    renderer.onerror = (event) => {
      event.preventDefault();
      fail();
    };
    renderer.onmessage = ({ data }: { data: Reply }) => {
      if (data.type === "failure") {
        fail();
        return;
      }
      if (data.body) caption(data.body);
      if (data.type === "ready") {
        ready = true;
        resolve();
      }
      drawing = false;
      if (pending) send();
    };
    renderer.postMessage({ type: "start", surface, view }, [surface]);
  });
  return {
    seek(seconds: number) {
      view.seconds = seconds;
      send();
    },
    resize(w: number, h: number) {
      view.width = w;
      view.height = h;
    },
    setQuality(q: { pixelRatio: number; detail: number }) {
      Object.assign(view, q);
    },
    dispose,
  };
}
