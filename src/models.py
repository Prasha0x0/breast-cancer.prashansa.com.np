"""Estimators shared by the training experiment and the descriptive folds."""

from sklearn.calibration import CalibratedClassifierCV
from sklearn.decomposition import PCA
from sklearn.ensemble import (
    AdaBoostClassifier,
    BaggingClassifier,
    GradientBoostingClassifier,
    RandomForestClassifier,
    StackingClassifier,
    VotingClassifier,
)
from sklearn.linear_model import LogisticRegression
from sklearn.naive_bayes import GaussianNB
from sklearn.neighbors import KNeighborsClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.svm import SVC
from sklearn.tree import DecisionTreeClassifier

SEED = 42


def models():
    lr = LogisticRegression(max_iter=5000)
    knn = KNeighborsClassifier(n_neighbors=5)
    rbf = CalibratedClassifierCV(SVC(kernel="rbf"), ensemble=False)
    base = [("lr", lr), ("svm", rbf), ("knn", knn)]
    estimators = {
        "Logistic Regression": lr,
        "KNN": knn,
        "SVM (linear)": CalibratedClassifierCV(SVC(kernel="linear"), ensemble=False),
        "SVM (RBF)": rbf,
        "Naive Bayes": GaussianNB(),
        "Decision Tree": DecisionTreeClassifier(max_depth=5, random_state=SEED),
        "Random Forest": RandomForestClassifier(n_estimators=300, random_state=SEED),
        "Gradient Boosting": GradientBoostingClassifier(random_state=SEED),
        "AdaBoost": AdaBoostClassifier(random_state=SEED),
        "PCA(10) + Logistic Regression": make_pipeline(PCA(10), lr),
        "Voting (hard)": VotingClassifier(base, voting="hard"),
        "Voting (soft)": VotingClassifier(base, voting="soft"),
        "Stacking (LR meta-model)": StackingClassifier(base, final_estimator=lr, cv=5),
        "Bagging (decision trees)": BaggingClassifier(
            n_estimators=100, random_state=SEED
        ),
    }
    return {
        name: make_pipeline(StandardScaler(), model)
        for name, model in estimators.items()
    }
