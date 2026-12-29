"""Summarize the fixed experiment. The interactive tables use training rows only."""

import csv
import hashlib
import json
from pathlib import Path
from statistics import NormalDist

import numpy as np
from sklearn.cluster import KMeans
from sklearn.decomposition import PCA
from sklearn.metrics import adjusted_rand_score
from sklearn.preprocessing import StandardScaler

from experiment import FOLDS, NAMES, REPEATS, RULE_MODEL, dataset
from models import SEED, models

ROOT = Path(__file__).resolve().parents[1]
RESULT = ROOT / "results"


def save(name, data):
    (RESULT / name).write_text(
        json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
        + "\n"
    )


def interval(count, total):
    """Wilson score interval, conditional on this fit and the sample split."""
    z = NormalDist().inv_cdf(0.975)
    p = count / total
    den = 1 + z * z / total
    center = (p + z * z / (2 * total)) / den
    radius = z * (p * (1 - p) / total + z * z / (4 * total * total)) ** 0.5 / den
    return [max(0, center - radius), min(1, center + radius)]


def counts(y, pred):
    tn, fp, fn, tp = np.bincount(2 * y + pred, minlength=4).tolist()
    return dict(
        tn=tn,
        fp=fp,
        fn=fn,
        tp=tp,
        recall=tp / (tp + fn),
        false_alarm_rate=fp / (fp + tn),
    )


def training(y, train, predictions):
    labels = y[train]
    probs = predictions["probabilities"]
    scores = {}
    thresholds = {}
    calibration = {}
    for m, name in enumerate(NAMES):
        if name == "Voting (hard)":
            continue
        series = probs[:, m]
        mean = series.mean(axis=0)
        scores[name] = dict(mean=mean.tolist(), sd=series.std(axis=0).tolist())
        thresholds[name] = [
            dict(threshold=i / 100, **counts(labels, mean >= i / 100))
            for i in range(101)
        ]
        bins = np.minimum((mean * 10).astype(int), 9)
        chart = []
        for i in np.unique(bins):
            mask = bins == i
            chart.append(
                dict(
                    lower=i.item() / 10,
                    upper=(i.item() + 1) / 10,
                    n=int(mask.sum()),
                    mean_probability=float(mean[mask].mean()),
                    malignant_fraction=float(labels[mask].mean()),
                )
            )
        calibration[name] = dict(bins=chart, brier=float(np.mean((mean - labels) ** 2)))
    save(
        "oof.json",
        dict(
            ids=train.tolist(),
            malignant=labels.tolist(),
            models=scores,
            seeds=list(range(SEED, SEED + REPEATS)),
        ),
    )
    save("thresholds.json", thresholds)
    costs = {}
    for name, rows in thresholds.items():
        choices = []
        for weight in range(101):
            best = min(
                rows,
                key=lambda row: (row["fp"] + weight * row["fn"], -row["threshold"]),
            )
            choices.append(
                dict(
                    weight=weight,
                    threshold=best["threshold"],
                    fp=best["fp"],
                    fn=best["fn"],
                )
            )
        costs[name] = choices
    save("costs.json", costs)
    save("calibration.json", calibration)
    chosen = max(
        (r for r in thresholds[RULE_MODEL] if r["recall"] >= 0.98),
        key=lambda r: r["threshold"],
    )
    return chosen


def describe(data, y, predictions):
    X = StandardScaler().fit_transform(data.data)
    pca = PCA().fit(X)
    coords = pca.transform(X)[:, :3]
    kmeans = KMeans(n_clusters=2, n_init=10, random_state=SEED).fit(X)
    cluster = kmeans.labels_
    majority = [int(y[cluster == c].mean() > 0.5) for c in range(2)]
    votes = predictions["film_votes"].T
    correct = (votes == y[:, None]).sum(axis=1)
    unanimous = votes.min(axis=1) == votes.max(axis=1)
    score = predictions["film_prob"][NAMES.index(RULE_MODEL)]
    samples = [
        dict(
            id=i,
            pc=coords[i].tolist(),
            mean_radius=float(data.data[i, 0]),
            mean_concavity=float(data.data[i, 6]),
            malignant=int(y[i]),
            cluster=int(cluster[i]),
            cluster_malignant=majority[cluster[i]],
            votes=votes[i].tolist(),
            probability=float(score[i]),
        )
        for i in range(len(y))
    ]
    save(
        "film.json",
        dict(model_names=NAMES, probability_model=RULE_MODEL, samples=samples),
    )
    var = pca.explained_variance_ratio_
    save(
        "components.json",
        dict(
            features=data.feature_names.tolist(),
            correlation=np.corrcoef(X.T).tolist(),
            variance_ratio=var.tolist(),
            cumulative_variance=var.cumsum().tolist(),
            loadings=pca.components_.tolist(),
        ),
    )
    return dict(
        samples=len(y),
        malignant=int(y.sum()),
        benign=int((y == 0).sum()),
        features=X.shape[1],
        models=len(NAMES),
        repeats=REPEATS,
        folds=FOLDS,
        first_three_variance=float(var[:3].sum()),
        components_95=int(np.searchsorted(var.cumsum(), 0.95) + 1),
        kmeans_ari=float(adjusted_rand_score(y, cluster)),
        unanimous=int(unanimous.sum()),
        disagree=int((~unanimous).sum()),
        all_correct=int((correct == len(NAMES)).sum()),
        all_wrong=int((correct == 0).sum()),
        majority_wrong=int((correct < len(NAMES) / 2).sum()),
        majority_wrong_ids=np.flatnonzero(correct < len(NAMES) / 2).tolist(),
    )


def evaluate(data, y, train, test, predictions, chosen):
    historical = json.loads((ROOT / "data/earlier-comparison.json").read_text())
    original = {r["model"]: r for r in historical["models"]}
    correct = (predictions["votes"] == y[train]).sum(axis=2)
    training_positives = y[train] == 1
    detected = predictions["votes"][:, :, training_positives].sum(axis=2)
    test_votes = []
    reference = correct[:, NAMES.index(RULE_MODEL)]
    rows = []
    for m, (name, estimator) in enumerate(models().items()):
        fitted = estimator.fit(data.data[train], y[train])
        test_x = data.data[test]
        pred = fitted.predict(test_x)
        test_votes.append(pred)
        c = counts(y[test], pred)
        acc = correct[:, m] / len(train)
        rows.append(
            dict(
                model=name,
                earlier=original[name],
                repeat_malignant_detected=detected[:, m].tolist(),
                repeat_correct=correct[:, m].tolist(),
                paired_correct_minus_rbf=(correct[:, m] - reference).tolist(),
                mean_accuracy=float(acc.mean()),
                min_accuracy=float(acc.min()),
                max_accuracy=float(acc.max()),
                sd_accuracy=float(acc.std()),
                test=dict(
                    **c,
                    accuracy=float((pred == y[test]).mean()),
                    accuracy_ci95=interval(c["tp"] + c["tn"], len(test)),
                    recall_ci95=interval(c["tp"], int(y[test].sum())),
                ),
            )
        )
        if name == RULE_MODEL:
            test_counts = counts(
                y[test], fitted.predict_proba(test_x)[:, 1] >= chosen["threshold"]
            )
            save(
                "fixed-rule.json",
                dict(
                    model=name,
                    threshold=chosen["threshold"],
                    target_recall=0.98,
                    training=chosen,
                    test=test_counts,
                    recall_ci95=interval(test_counts["tp"], int(y[test].sum())),
                ),
            )
    correct_per_sample = (np.array(test_votes) == y[test]).sum(axis=0)
    save(
        "test-agreement.json",
        dict(
            ids=test.tolist(),
            correct_model_count=correct_per_sample.tolist(),
            all_correct=int((correct_per_sample == len(NAMES)).sum()),
            majority_wrong=int((correct_per_sample < len(NAMES) / 2).sum()),
            majority_wrong_ids=test[correct_per_sample < len(NAMES) / 2].tolist(),
        ),
    )
    save("models.json", rows)
    save("earlier-grid.json", historical["grid"])


def report(directory):
    data, y, train, test = dataset()
    with np.load(directory / "folds.npz") as predictions:
        chosen = training(y, train, predictions)
        evaluate(data, y, train, test, predictions, chosen)
        summary = describe(data, y, predictions)
    summary.update(
        training=len(train),
        test=len(test),
        test_malignant=int(y[test].sum()),
        train_malignant=int(y[train].sum()),
        test_recall_step=1 / float(y[test].sum()),
    )
    save("summary.json", summary)
    path = ROOT / "data/samples.csv"
    with path.open("w", newline="") as handle:
        writer = csv.writer(handle, lineterminator="\n")
        writer.writerow(["id", *data.feature_names, "malignant"])
        for i, row in enumerate(data.data):
            writer.writerow([i, *row, int(y[i])])
    save(
        "data-manifest.json",
        dict(
            file="data/samples.csv",
            sha256=hashlib.sha256(path.read_bytes()).hexdigest(),
        ),
    )
