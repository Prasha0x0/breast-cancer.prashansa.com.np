import summary from "../data/summary.json";
import models from "../data/models.json";
import rule from "../data/fixed-rule.json";
export { summary, rule };
export const pct = (value: number, digits = 1) =>
  (value * 100).toFixed(digits) + "%";
export const modelRows = [...models].sort(
  (a, b) => b.mean_accuracy - a.mean_accuracy,
);
export const highestEarlier = Math.max(
  ...models.map((row) => row.earlier.cv_accuracy),
);
export const range = (values: number[]) =>
  Math.min(...values) + " to " + Math.max(...values);
export const initialModel = rule.model;
export const countLabels = {
  fn: "Recorded malignant, predicted benign",
  fp: "Recorded benign, predicted malignant",
  tp: "Recorded malignant, predicted malignant",
  tn: "Recorded benign, predicted benign",
};
