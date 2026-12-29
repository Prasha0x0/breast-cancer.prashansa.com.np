"""Compute out-of-fold votes and probabilities, in original split order."""

from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from sklearn.base import clone
from sklearn.datasets import load_breast_cancer
from sklearn.model_selection import StratifiedKFold, train_test_split
from threadpoolctl import threadpool_limits

from models import SEED, models

NAMES = list(models())
REPEATS = 20
FOLDS = 5
RULE_MODEL = "SVM (RBF)"


def dataset():
    data = load_breast_cancer()
    y = 1 - data.target
    train, test = train_test_split(
        np.arange(len(y)), test_size=0.2, stratify=y, random_state=SEED
    )
    return data, y, train, test


def repeat(task):
    descriptive, seed = task
    data, y, train, _ = dataset()
    ids = np.arange(len(y)) if descriptive else train
    X, y = data.data[ids], y[ids]
    votes = np.empty((len(NAMES), len(y)), dtype=np.uint8)
    probabilities = np.full(votes.shape, np.nan)
    folds = StratifiedKFold(FOLDS, shuffle=True, random_state=seed)
    for fit, valid in folds.split(X, y):
        for m, (name, estimator) in enumerate(models().items()):
            model = clone(estimator).fit(X[fit], y[fit])
            votes[m, valid] = model.predict(X[valid])
            if name != "Voting (hard)":
                probabilities[m, valid] = model.predict_proba(X[valid])[:, 1]
    return votes, probabilities


def compute(directory):
    tasks = [(False, seed) for seed in range(SEED, SEED + REPEATS)] + [(True, SEED)]
    with threadpool_limits(1), ProcessPoolExecutor(max_workers=4) as pool:
        batches = list(pool.map(repeat, tasks))
    pred, prob = zip(*batches[:-1])
    np.savez(
        directory / "folds.npz",
        votes=pred,
        probabilities=prob,
        film_votes=batches[-1][0],
        film_prob=batches[-1][1],
    )


if __name__ == "__main__":
    import sys

    compute(Path(sys.argv[1]))
