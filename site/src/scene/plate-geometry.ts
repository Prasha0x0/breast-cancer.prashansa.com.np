import * as THREE from "three";

// Two bevels catch light above and below the cut edge. All model slides
// share this geometry and carry separate printed textures.
export function plateGeometry(width: number, height: number) {
  const positions: number[] = [],
    coords: number[] = [],
    bands: number[] = [];
  const indices: number[] = [];
  function vertex(x: number, y: number, z: number, band: number) {
    positions.push(x, y, z);
    coords.push(0.5 + x / width, 0.5 + y / height);
    bands.push(band);
    return bands.length - 1;
  }
  const center = vertex(0, 0, 0, 0);
  function contour(inset: number, z: number, band: number) {
    const start = bands.length;
    const r = 0.095 - inset;
    for (let corner = 0; corner < 4; corner++) {
      const x = (corner === 0 || corner === 3 ? 1 : -1) * (width / 2 - 0.095);
      const y = (corner < 2 ? 1 : -1) * (height / 2 - 0.095);
      for (let i = 0; i <= 5; i++) {
        const a = ((corner + i / 5) * Math.PI) / 2;
        vertex(x + r * Math.cos(a), y + r * Math.sin(a), z, band);
      }
    }
    return start;
  }
  const top = contour(0.018, 0, 0);
  for (let i = 0; i < 24; i++)
    indices.push(center, top + i, top + ((i + 1) % 24));
  for (const [a, b] of [
    [contour(0.018, 0, 1), contour(0, -0.017, 1)],
    [contour(0, -0.017, 2), contour(0, -0.069, 2)],
    [contour(0, -0.069, 3), contour(0.015, -0.084, 3)],
  ]) {
    for (let i = 0; i < 24; i++) {
      const j = (i + 1) % 24;
      indices.push(a + i, b + i, a + j, a + j, b + i, b + j);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(coords, 2));
  geometry.setAttribute("band", new THREE.Float32BufferAttribute(bands, 1));
  geometry.setIndex(indices);
  return geometry;
}
