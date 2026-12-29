export const lowPixelRatio = 0.45;

// Software contexts can render explicitly requested captures. During ordinary
// playback use the responsive chapter stills on these devices.
export function hardwareContext(canvas: HTMLCanvasElement | OffscreenCanvas) {
  const gl = canvas.getContext("webgl2", {
    failIfMajorPerformanceCaveat: true,
    alpha: false,
    antialias: false,
    depth: false,
  }) as WebGL2RenderingContext | null;
  if (!gl) return false;
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const name = String(
    gl.getParameter(info?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER),
  );
  return !/swiftshader|llvmpipe|software|softpipe|basic render/i.test(name);
}
