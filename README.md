# Where fourteen models disagree

**Study project, not for medical use.**

[Live site](https://breast-cancer.prashansa.com.np) · [WIA hub](https://wia.prashansa.com.np) · [Portfolio](https://prashansa.com.np)

A sample is a dataset record with a class and measurements from a digitized fine needle aspirate image.

![Range of correct predictions for each model across repeated splits](figures/comparison.svg)

<!-- results begin -->

In the saved comparison, 3 models tied at 97.58% accuracy: the RBF support vector machine, logistic regression on principal components and hard voting. The RBF support vector machine came first because recall broke the tie. Recall is the share of malignant samples classified as malignant. Repeating the split changes the order. I cannot name a single best model from these results.

| Model | Earlier CV accuracy | Mean accuracy across repeats | Correct samples per repeat (range) | Difference from RBF on the same repeat (range) | Earlier test recall |
| --- | ---: | ---: | ---: | ---: | ---: |
| Voting (soft) | 97.36% | 97.46% | 439 to 446 | -1 to +6 | 92.9% |
| Stacking (LR meta-model) | 97.36% | 97.45% | 439 to 446 | -1 to +6 | 92.9% |
| PCA(10) + Logistic Regression | 97.58% | 97.44% | 441 to 446 | -1 to +6 | 92.9% |
| Voting (hard) | 97.58% | 97.36% | 439 to 446 | +0 to +5 | 92.9% |
| Logistic Regression | 97.36% | 97.23% | 439 to 445 | -3 to +6 | 92.9% |
| SVM (linear) | 96.70% | 96.88% | 439 to 445 | -4 to +3 | 88.1% |
| SVM (RBF) | 97.58% | 96.87% | 437 to 444 | +0 to +0 | 95.2% |
| AdaBoost | 96.70% | 96.35% | 435 to 443 | -7 to +5 | 95.2% |
| KNN | 96.48% | 96.23% | 434 to 441 | -8 to +1 | 90.5% |
| Random Forest | 96.04% | 95.63% | 432 to 439 | -9 to -1 | 92.9% |
| Gradient Boosting | 96.70% | 95.62% | 431 to 440 | -10 to -1 | 90.5% |
| Bagging (decision trees) | 96.26% | 95.04% | 428 to 438 | -12 to -5 | 92.9% |
| Naive Bayes | 93.85% | 93.70% | 425 to 428 | -18 to -10 | 85.7% |
| Decision Tree | 90.77% | 92.66% | 413 to 429 | -31 to -13 | 83.3% |

The ranges describe 20 assignments of the same 455 training samples to 5 folds. They show how sensitive the count is to the split. Each repeat reuses the same samples. [Model results](results/models.json) · [Saved comparison](data/earlier-comparison.json)

### Two kinds of mistakes

At the fixed training threshold of 0.20, the model classified 41 of 42 held-out malignant samples as malignant. The count of malignant samples that were missed was 1. In these records, that means the recorded class is malignant and the model predicted benign. For 3 samples the recorded class was benign and the model predicted malignant. Recall was 97.6% (95% Wilson interval 87.7% to 99.6%). Among 114 test samples, changing the classification of one malignant sample moves recall by 2.4 percentage points. This interval describes sampling uncertainty for a fixed model. It cannot measure how results would change in a different setting. [Fixed rule](results/fixed-rule.json) · [Predefined protocol](PROTOCOL.md)

I use out-of-fold probabilities for the threshold and cost exercises. For each training sample, I average scores from fits that excluded that sample. The calibration figure groups those scores into bins and compares predicted probabilities with observed fractions. In the lowest bin, 263 samples had an average predicted probability of 1.3%, and 1.1% were malignant. Bins with few samples give imprecise fractions. [Bin counts and means](results/calibration.json)

![RBF probability calibration across training samples](figures/calibration.svg)

### Measurements and agreement

The first three principal components explain 72.6% of the variation after standardization. My earlier summary confused features with components. It takes 10 components to reach 95%. Each is a weighted combination of the 30 original measurements. K-Means uses all 569 standardized rows for a description. Its adjusted Rand index is 0.654, a measure of agreement with the recorded classes after accounting for chance. [Components](results/components.json) · [Summary](results/summary.json)

At their ordinary decision rules, all models classified 98 of the 114 held-out samples correctly. A majority differed from the recorded class on 3. [Held-out agreement](results/test-agreement.json)

In the separate descriptive folds, all fourteen models agreed on 495 samples. They all classified 492 correctly. A majority classified 13 incorrectly. Agreement can include a shared mistake. [Sample votes](results/film.json)

<!-- results end -->

## What changed

The table includes the linear support vector machine. For each evaluation I fit the scaler and any component transformation on the training rows. I score each model using its own predictions on the rows left out. [Model pipelines](src/models.py) · [Evaluation code](src/experiment.py)

The saved comparison lists an RBF kernel, C of 1 and gamma set to scale. The reported search settings match the defaults. [Earlier search](results/earlier-grid.json)

## Run the study

With Git and uv installed, the following commands rebuild the study and check the results. The dataset ships with scikit-learn.

```bash
git clone https://github.com/Prasha0x0/breast-cancer.prashansa.com.np.git
cd breast-cancer.prashansa.com.np
uv run --frozen python analysis.py run && uv run --frozen pytest -q
```

The atlas uses the saved study results. A fresh fit with the same folds and seeds produced the same model votes and counts at every slider setting. Some raw probability scores differed slightly from the saved values. [Descriptive votes](results/film.json) · [Training scores](results/oof.json) · [Threshold counts](results/thresholds.json)

To refresh the figures, README table and site data from the saved results, run `uv run --frozen python analysis.py export`. [Open the notebook in Colab](https://colab.research.google.com/github/Prasha0x0/breast-cancer.prashansa.com.np/blob/main/notebooks/breast-cancer.ipynb)

The results describe one diagnostic dataset. I have no independent dataset here for testing how the models generalize. The code uses the MIT licence. The dataset is available under CC BY 4.0. [Data and attribution](data/README.md) · [How to cite the study](CITATION.cff) · [Export fields](results/README.md)

## Run the atlas

From the repository root, with Node 26 on the path, start the local site with these commands.

```bash
cd site
npm ci
npm run dev
```

To check the release build, install the matching Chromium with `npx playwright install --with-deps chromium` and run `npm run verify`. The static site and printable paper are in `site/dist/`. Run `node scripts/check-interactions.mjs` from `site/` to check the controls against the exported results.

With the site built, `npm run measure` measures low-detail frames at 960 × 540 in software WebGL. `npm run social` captures the opening sample and its model votes for the sharing image.
