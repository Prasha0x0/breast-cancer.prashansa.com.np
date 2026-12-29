import type { Sample } from "../scene/timeline";

// This dataset row has an even split among the descriptive votes.
export const featuredRow = 213;

export function outlineRadius(sample: Sample, angle: number) {
  return sample.mean_radius *
    (1 + sample.mean_concavity * Math.cos(3 * angle + sample.id));
}
