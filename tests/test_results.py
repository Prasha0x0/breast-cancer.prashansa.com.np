import csv
import hashlib
import json
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from experiment import dataset
from publish_results import evidence
from report import counts, interval


def read(name):
    return json.loads((ROOT / "results" / name).read_text())


def test_export_matches_results():
    for src in (ROOT / "results").glob("*.json"):
        assert src.read_bytes() == (ROOT / "site/src/data" / src.name).read_bytes(), (
            src.name
        )


def test_sample_source():
    data, y, _, _ = dataset()
    path = ROOT / "data/samples.csv"
    assert (
        hashlib.sha256(path.read_bytes()).hexdigest()
        == read("data-manifest.json")["sha256"]
    )
    with path.open() as f:
        rows = list(csv.reader(f))
    assert rows[0] == ["id", *data.feature_names, "malignant"]
    x = np.asarray(rows[1:], dtype=float)
    np.testing.assert_array_equal(x[:, 0], np.arange(len(y)))
    np.testing.assert_array_equal(x[:, 1:-1], data.data)
    np.testing.assert_array_equal(x[:, -1], y)


def test_film_agreement():
    film = read("film.json")
    summary = read("summary.json")
    data, y, _, _ = dataset()
    samples = film["samples"]
    assert len(samples) == summary["samples"] == len(y)
    votes = np.asarray([r["votes"] for r in samples])
    assert votes.shape == (569, 14)
    assert set(np.unique(votes)) == {0, 1}
    assert [r["id"] for r in samples] == list(range(len(y)))
    np.testing.assert_array_equal([r["malignant"] for r in samples], y)
    for field, index in [("mean_radius", 0), ("mean_concavity", 6)]:
        np.testing.assert_array_equal([r[field] for r in samples], data.data[:, index])
    correct = (votes == y[:, None]).sum(axis=1)
    assert summary["all_correct"] == sum(correct == 14)
    assert summary["all_wrong"] == sum(correct == 0)
    assert summary["unanimous"] == summary["all_correct"] + summary["all_wrong"]
    assert summary["majority_wrong_ids"] == np.flatnonzero(correct < 7).tolist()
    assert summary["disagree"] == len(y) - summary["unanimous"]
    assert summary["majority_wrong"] == sum(correct < 7)
    from sklearn.metrics import adjusted_rand_score

    assert summary["kmeans_ari"] == adjusted_rand_score(
        y, [s["cluster"] for s in samples]
    )


def test_training_counts_and_costs():
    _, y, ids, test = dataset()
    oof = read("oof.json")
    tables = read("thresholds.json")
    costs = read("costs.json")
    calibrations = read("calibration.json")
    assert not set(test).intersection(oof["ids"])
    assert oof["ids"] == ids.tolist()
    labels = y[ids]
    assert oof["malignant"] == labels.tolist()
    assert oof["seeds"] == list(range(42, 62))
    assert (
        set(tables)
        == set(oof["models"])
        == set(read("film.json")["model_names"]) - {"Voting (hard)"}
    )
    for name, dist in oof["models"].items():
        p = np.array(dist["mean"])
        assert p.shape == (455,)
        assert np.all((p >= 0) & (p <= 1))
        assert len(dist["sd"]) == len(p) and min(dist["sd"]) >= 0
        rows = tables[name]
        assert [r["threshold"] for r in rows] == [i / 100 for i in range(101)]
        for r in rows:
            assert r == dict(
                threshold=r["threshold"], **counts(labels, p >= r["threshold"])
            )
        for choice in costs[name]:
            weight = choice["weight"]
            best = min(
                rows, key=lambda r: (weight * r["fn"] + r["fp"], -r["threshold"])
            )
            assert choice["threshold"] == best["threshold"]
        bins = calibrations[name]["bins"]
        assert sum(b["n"] for b in bins) == len(p)
        assert np.isclose(
            sum(b["n"] * b["malignant_fraction"] for b in bins), labels.sum()
        )


def test_protocol_and_intervals():
    rule = read("fixed-rule.json")
    rows = read("thresholds.json")[rule["model"]]
    assert rule["threshold"] == max(r["threshold"] for r in rows if r["recall"] >= 0.98)
    c = rule["test"]
    assert [c[k] for k in ("tn", "fp", "fn", "tp")] == [69, 3, 1, 41]
    assert c["recall"] == 41 / 42
    assert rule["recall_ci95"] == interval(41, 42)
    s = read("summary.json")
    assert s["test_recall_step"] == 1 / s["test_malignant"]


def test_comparison_and_readme():
    rows = read("models.json")
    assert len(rows) == len(set(r["model"] for r in rows)) == 14
    rbf = next(r for r in rows if r["model"] == "SVM (RBF)")
    for r in rows:
        n = np.array(r["repeat_correct"])
        assert len(n) == 20
        assert r["paired_correct_minus_rbf"] == (n - rbf["repeat_correct"]).tolist()
        assert np.isclose(r["mean_accuracy"], n.mean() / 455)
        assert np.isclose(r["earlier"]["cv_accuracy"], n[0] / 455, atol=0.00005)
    summary = read("summary.json")
    var = read("components.json")["variance_ratio"]
    assert np.isclose(sum(var[:3]), summary["first_three_variance"])
    assert np.searchsorted(np.cumsum(var), 0.95) + 1 == summary["components_95"]
    assert evidence(rows) in (ROOT / "README.md").read_text()


def test_held_out_agreement_and_model_totals():
    _, y, train, test = dataset()
    agreement = read("test-agreement.json")
    assert agreement["ids"] == test.tolist()
    correct = np.array(agreement["correct_model_count"])
    assert agreement["all_correct"] == sum(correct == 14) == 98
    assert agreement["majority_wrong"] == sum(correct < 7) == 3
    assert agreement["majority_wrong_ids"] == test[correct < 7].tolist()
    rows = read("models.json")
    assert sum(correct) == sum(r["test"]["tp"] + r["test"]["tn"] for r in rows)
    for r in rows:
        detected = r["repeat_malignant_detected"]
        assert len(detected) == 20
        assert np.isclose(
            detected[0] / y[train].sum(), r["earlier"]["cv_recall"], atol=0.00005
        )
