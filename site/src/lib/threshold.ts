export interface Counts {
  threshold: number;
  fn: number;
  fp: number;
  tn: number;
  tp: number;
  recall: number;
  false_alarm_rate: number;
}
export interface TrainingView {
  model: string;
  ids: number[];
  malignant: number[];
  mean: number[];
  sd: number[];
  rows: Counts[];
  costs: { weight: number; threshold: number; fp: number; fn: number }[];
}
// Validate the downloaded table before changing any of the displayed evidence.
export function readTrainingView(value: TrainingView, model: string, samples: number,
  thresholdSteps: number, weights: number): TrainingView {
  const series = [value.ids, value.malignant, value.mean, value.sd];
  const scoresOK = series.every(values => Array.isArray(values) && values.length === samples &&
    values.every(Number.isFinite));
  const rowsOK = Array.isArray(value.rows) && value.rows.length === thresholdSteps &&
    value.rows.every((row, i) => row.threshold === i / (thresholdSteps - 1) &&
      [row.fn,row.fp,row.tn,row.tp,row.recall,row.false_alarm_rate].every(Number.isFinite));
  const costsOK = Array.isArray(value.costs) && value.costs.length === weights &&
    value.costs.every((cost,i) => cost.weight === i &&
      value.rows.some(row => row.threshold === cost.threshold));
  if (value.model !== model || !scoresOK || !rowsOK || !costsOK)
    throw Error("Incomplete training scores");
  return value;
}
export function rocPath(rows: Counts[]) {
  return rows
    .map(
      (r, i) =>
        (i ? "L" : "M") +
        (44 + 250 * r.false_alarm_rate).toFixed(2) +
        " " +
        (153 - 135 * r.recall).toFixed(2),
    )
    .join(" ");
}
// Spread neighbouring marks within each recorded class. The horizontal position always stays exact.
export function scorePoints(data: TrainingView) {
  const bins = new Map<number, number[]>();
  for (const [i, p] of data.mean.entries()) {
    const bin = data.malignant[i] * 100 + Math.min(79, Math.floor(p * 80));
    if (!bins.has(bin)) bins.set(bin, []);
    bins.get(bin)!.push(i);
  }
  const points: { x: number; y: number }[] = Array(data.ids.length);
  for (const indices of bins.values())
    indices.forEach((i, k) => {
      const spread = Math.min(34, (indices.length - 1) * 4.1);
      const displacement =
        indices.length > 1 ? (k / (indices.length - 1) - 0.5) * spread : 0;
      points[i] = {
        x: 12 + 596 * data.mean[i],
        y: (data.malignant[i] ? 80 : 31) + displacement,
      };
    });
  return points;
}
