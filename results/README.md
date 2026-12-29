# Reading the exports

Study project, not for medical use.

All fractions run from zero to one. A positive prediction means malignant. A false alarm is a benign sample classified as malignant. A false negative is a malignant sample that was missed.

| File | Contents |
| --- | --- |
| summary.json | Dataset size, split counts, descriptive agreement and component summaries |
| components.json | Feature names, correlation matrix, component weights and variance fractions in component order |
| film.json | One entry per dataset row, in row order. Each has three component coordinates, mean radius and concavity, an observed class and a cluster. The cluster class is assigned by majority after fitting. The vote array follows model_names. The RBF probability belongs to the whole-dataset descriptive folds. The cell outline is an illustration. |
| models.json | Earlier comparison, repeated training accuracy and held-out counts at each estimator's ordinary decision rule. Each repeat_correct entry counts correct samples out of one complete pass through training. repeat_malignant_detected counts correctly classified malignant training samples in each repeat. Paired differences subtract the RBF count on the same folds. |
| oof.json | Training row ids and true classes. For each probability model, mean and population standard deviation arrays follow the same row order. Both summarize probabilities across the listed seeds. |
| thresholds.json | By model, training counts and rates for each hundredth, applied to the unrounded sample means. tp means malignant samples classified as malignant, tn means benign samples classified as benign, fp means false alarms, fn means malignant samples that were missed. |
| costs.json | By model, the threshold for each integer miss weight, minimizing fp + weight × fn. Ties go to the higher threshold. |
| calibration.json | By model, nonempty equal-width bins of training mean probabilities. Compare the mean prediction with the observed fraction malignant. Brier is the mean squared probability error. |
| fixed-rule.json | The locked training choice and one held-out evaluation at that choice. |
| test-agreement.json | Correct model count for each held-out sample at the ordinary model decision rules. The identifiers join to the sample CSV. |
| earlier-grid.json | Parameters and training F1 from the earlier grid search. |
| data-manifest.json | SHA-256 of the sample CSV. |

The lab uses oof.json and thresholds.json. Trying different settings on the held-out rows would turn those rows into part of the selection process. The film describes all samples and uses its own out-of-fold predictions. Neither its votes nor its probability plane supplies evidence for the held-out evaluation.
