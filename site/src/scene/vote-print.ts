import { DataTexture, NearestFilter, RGBAFormat } from "three";
import { project } from "./projection.ts";
import type { Sample } from "./timeline";

export const textureWidth = 1152,
  textureHeight = 400;

export function printPositions(samples: Sample[]) {
  const rows = samples
    .map((sample) => ({
      sample,
      point: project(sample.pc[0], sample.pc[1], sample.pc[2]),
    }))
    .sort((a, b) => b.point.depth - a.point.depth);
  const xs = rows.map((row) => row.point.x),
    ys = rows.map((row) => row.point.y);
  const xmin = Math.min(...xs),
    xmax = Math.max(...xs);
  const ymin = Math.min(...ys),
    ymax = Math.max(...ys);
  return rows.map(({ sample, point }) => ({
    sample,
    u: 0.4 + (0.54 * (point.x - xmin)) / (xmax - xmin),
    v: 0.11 + (0.7 * (point.y - ymin)) / (ymax - ymin),
  }));
}

export function markRadius(sample: Sample) {
  return sample.mean_radius * 0.23;
}

export function markStroke(radius: number) {
  return Math.max(1.4, radius * 0.18);
}

// The print is crowded. Resolve ownership before applying any light so a
// second sample cannot inherit a neighbour's vote, including at a ring centre.
export function disputeTexture(rows: ReturnType<typeof printPositions>) {
  const pixels = new Uint8Array(textureWidth * textureHeight * 4);
  const distances = new Float32Array(textureWidth * textureHeight).fill(
    Infinity,
  );
  const largest = Math.max(...rows.map(({ sample }) => markRadius(sample)));
  const maxRadius = largest + markStroke(largest) / 2;
  for (const { sample, u, v } of rows) {
    const cx = u * textureWidth,
      cy = v * textureHeight;
    const radius = markRadius(sample);
    const stroke = markStroke(radius);
    const outer = radius + stroke / 2;
    const split = sample.votes.some((vote) => vote !== sample.votes[0]);
    const votes = sample.votes.reduce((bits, vote, i) => bits | (vote << i), 0);
    // Include non-illuminated neighbours in the distance comparison. Each
    // texel ends up with its closest centre even when that mark is smaller.
    for (
      let y = Math.max(0, Math.floor(cy - maxRadius));
      y < Math.min(textureHeight, cy + maxRadius);
      y++
    ) {
      for (
        let x = Math.max(0, Math.floor(cx - maxRadius));
        x < Math.min(textureWidth, cx + maxRadius);
        x++
      ) {
        const d2 = (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2;
        const pixel = y * textureWidth + x;
        if (d2 >= distances[pixel]) continue;
        distances[pixel] = d2;
        const offset = pixel * 4;
        if (!split || d2 >= outer * outer) {
          pixels.fill(0, offset, offset + 4);
          continue;
        }
        const distance = Math.sqrt(d2);
        // RG stores the fourteen votes of this owner, B its ring and A the
        // coverage of its printed mark. Glass reflections use no data mask.
        pixels[offset] = votes & 255;
        pixels[offset + 1] = votes >>> 8;
        pixels[offset + 2] = Math.round(
          255 *
            Math.min(1, Math.max(0, 1 - Math.abs(distance - radius) / stroke)),
        );
        pixels[offset + 3] = Math.round(255 * Math.min(1, outer - distance));
      }
    }
  }
  const texture = new DataTexture(
    pixels,
    textureWidth,
    textureHeight,
    RGBAFormat,
  );
  // Interpolating votes or averaging coverage across owners changes the data.
  texture.minFilter = texture.magFilter = NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}
