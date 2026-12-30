import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { NearestFilter } from "three";
import {
  disputeTexture,
  markRadius,
  printPositions,
} from "../src/scene/vote-print.ts";

const read = (name) =>
  JSON.parse(
    readFileSync(new URL("../src/data/" + name + ".json", import.meta.url)),
  );
const film = read("film"),
  summary = read("summary");
const rows = printPositions(film.samples);
const texture = disputeTexture(rows);
const { width, height, data } = texture.image;
const records = rows.map(({ sample, u, v }) => ({
  x: u * width,
  y: v * height,
  sample,
  split: sample.votes.includes(1) && sample.votes.includes(0),
}));

test("the dispute texture identifies every printed centre and preserves its fourteen votes", () => {
  assert.equal(texture.flipY, false);
  assert.equal(texture.generateMipmaps, false);
  assert.equal(texture.magFilter, NearestFilter);
  assert.equal(texture.minFilter, NearestFilter);
  let lit = 0;
  for (const { x, y, sample, split } of records) {
    const k = 4 * (Math.floor(y) * width + Math.floor(x));
    assert.equal(data[k + 3] > 0, split, "row " + sample.id);
    if (!split) continue;
    lit++;
    const bits = data[k] + 256 * data[k + 1];
    assert.deepEqual(
      sample.votes.map((_, m) => (bits >> m) & 1),
      sample.votes,
      "row " + sample.id,
    );
  }
  assert.equal(lit, summary.disagree);
  assert.equal(records.length - lit, summary.unanimous);
  assert.equal(records.length, summary.samples);
});

test("every illuminated texel belongs to a split record and stays within its printed mark", () => {
  for (let k = 0; k < data.length; k += 4) {
    if (!data[k + 3]) continue;
    const x = ((k / 4) % width) + 0.5,
      y = Math.floor(k / 4 / width) + 0.5;
    let closest,
      distance = Infinity;
    for (const row of records) {
      const d = (x - row.x) ** 2 + (y - row.y) ** 2;
      if (d < distance) {
        closest = row;
        distance = d;
      }
    }
    assert.ok(closest.split, "Spill onto unanimous row " + closest.sample.id);
    const r = markRadius(closest.sample);
    assert.ok(Math.sqrt(distance) < r + Math.max(1.4, 0.18 * r) / 2);
  }
});
