import { featuredRow } from "./illustration";
import { columns } from "./votes";
import { project } from "../scene/projection";

const projected = columns.map(({ pc }) => project(pc[0], pc[1], pc[2]));
const x = projected.map((p) => p.x),
  y = projected.map((p) => p.y);
const left = Math.min(...x),
  right = Math.max(...x);
const bottom = Math.min(...y),
  top = Math.max(...y);
const scale = Math.min(310 / (right - left), 198 / (top - bottom));
const round = (n: number) => Math.round(n * 100) / 100;

export const specimens = columns.map((row, index) => ({
  id: row.id,
  recorded: row.malignant,
  mask: row.votes.reduce((mask, vote, i) => mask | (vote << i), 0),
  x: round(180 + scale * (projected[index].x - (right + left) / 2)),
  y: round(115 - scale * (projected[index].y - (top + bottom) / 2)),
  pc: row.pc.map(round),
}));
export type Specimen = (typeof specimens)[number];
export const defaultColumn = columns.findIndex(row => row.id === featuredRow);
export const sharedErrors = columns.flatMap((row, index) =>
  row.votes.every((vote) => vote !== row.malignant) ? [index] : [],
);
export const className = (vote: number) => (vote ? "malignant" : "benign");
export function dotPath(recorded: number) {
  return specimens
    .filter((s) => s.recorded === recorded)
    .map(
      ({ x, y }) =>
        `M${x},${y}m-1.55,0a1.55,1.55 0 1,0 3.1,0a1.55,1.55 0 1,0 -3.1,0`,
    )
    .join("");
}
