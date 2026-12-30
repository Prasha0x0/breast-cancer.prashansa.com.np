import assert from "node:assert/strict";
import {
  printPositions,
  textureWidth,
  textureHeight,
} from "../src/scene/vote-print.ts";

// Read the texture actually bound to the glass shader in the production build.
export async function checkVoteTexture(browser, origin, film) {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  try {
    await page.goto(origin + "/?film=0");
    await page.waitForFunction(() => window.__film);
    const centres = printPositions(film.samples).map(({ sample, u, v }) => ({
      id: sample.id,
      u,
      v,
    }));
    const received = await page.evaluate(
      async (centres) => {
        const gl = document
          .querySelector(".film-art canvas")
          .getContext("webgl2");
        const draw = gl.drawElements.bind(gl);
        let texture;
        const active = gl.getParameter(gl.ACTIVE_TEXTURE);
        gl.drawElements = (...args) => {
          const program = gl.getParameter(gl.CURRENT_PROGRAM);
          const uniform = gl.getUniformLocation(program, "disputed");
          if (!texture && uniform) {
            const unit = gl.getUniform(program, uniform);
            const prev = gl.getParameter(gl.ACTIVE_TEXTURE);
            gl.activeTexture(gl.TEXTURE0 + unit);
            texture = gl.getParameter(gl.TEXTURE_BINDING_2D);
            gl.activeTexture(prev);
          }
          draw(...args);
        };
        try {
          await window.__film.seek(19.65);
        } finally {
          gl.drawElements = draw;
        }
        if (!texture) throw Error("No dispute print on the live glass");
        const previous = gl.getParameter(gl.TEXTURE_BINDING_2D);
        const fb = gl.createFramebuffer(),
          before = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
        try {
          gl.bindTexture(gl.TEXTURE_2D, texture);
          const nearest = [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].every(
            (parameter) =>
              gl.getTexParameter(gl.TEXTURE_2D, parameter) === gl.NEAREST,
          );
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb);
          gl.framebufferTexture2D(
            gl.READ_FRAMEBUFFER,
            gl.COLOR_ATTACHMENT0,
            gl.TEXTURE_2D,
            texture,
            0,
          );
          if (
            gl.checkFramebufferStatus(gl.READ_FRAMEBUFFER) !==
            gl.FRAMEBUFFER_COMPLETE
          )
            throw Error("Could not read the vote print");
          const { width, height, points } = centres;
          const image = new Uint8Array(width * height * 4);
          gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, image);
          return {
            nearest,
            points: points.map(({ id, u, v }) => {
              const k =
                4 * (Math.floor(u * width) + Math.floor(v * height) * width);
              return {
                id,
                coverage: image[k + 3],
                bits: image[k] + 256 * image[k + 1],
              };
            }),
          };
        } finally {
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, before);
          gl.deleteFramebuffer(fb);
          gl.bindTexture(gl.TEXTURE_2D, previous);
          gl.activeTexture(active);
        }
      },
      { points: centres, width: textureWidth, height: textureHeight },
    );
    assert.ok(received.nearest, "Vote texture must preserve individual texels");
    const byId = new Map(film.samples.map((s) => [s.id, s.votes]));
    for (const { id, coverage, bits } of received.points) {
      const votes = byId.get(id);
      const split = votes.includes(0) && votes.includes(1);
      assert.equal(coverage > 0, split, "GPU dispute coverage for row " + id);
      if (split)
        assert.deepEqual(
          votes.map((_, i) => (bits >> i) & 1),
          votes,
          "GPU votes for row " + id,
        );
      byId.delete(id);
    }
    assert.equal(byId.size, 0);
  } finally {
    await page.close();
  }
}
