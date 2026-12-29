import scores from "../data/oof.json";
import tables from "../data/thresholds.json";
import costs from "../data/costs.json";
import type { TrainingView } from "./threshold";
export type Model = keyof typeof scores.models;
export const models = Object.keys(scores.models) as Model[];
export const modelURL = (model: Model) =>
  "/scores/" + models.indexOf(model) + ".json";
export function trainingData(model: Model): TrainingView {
  return {
    model,
    ids: scores.ids,
    malignant: scores.malignant,
    ...scores.models[model],
    rows: tables[model],
    costs: costs[model],
  };
}
