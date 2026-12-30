"""The three models that see one row at a time. Each takes a feature table and returns a probability."""
from __future__ import annotations

import numpy as np


class Prior:
    """How often the event happens, whatever the inputs. The floor every other model must beat."""
    grid = [{}]

    def __init__(self, **_):
        self.p = 0.0

    def fit(self, x, y, weight=None):
        self.p = float(np.average(y, weights=weight))
        return self

    def predict(self, x):
        return np.full(len(x), self.p)


class Linear:
    """Logistic regression. Missing readings are filled with the training median and flagged."""
    grid = [{"C": c} for c in (0.01, 0.1, 1.0)]

    def __init__(self, C=1.0):
        self.C = C

    def fit(self, x, y, weight=None):
        from sklearn.linear_model import LogisticRegression
        self.middle = np.nanmedian(x, axis=0)
        self.scale = np.nanstd(x, axis=0) + 1e-9
        self.m = LogisticRegression(alpha=1 / self.C, max_iter=3000).fit(self._prep(x), y, sample_weight=weight)
        return self

    def _prep(self, x):
        gap = np.isnan(x).astype(float)
        return np.column_stack([(np.where(np.isnan(x), self.middle, x) - self.middle) / self.scale, gap.mean(1)])

    def predict(self, x):
        return self.m.predict_proba(self._prep(x))[:, 1]


class Forest:
    """Random forest, with the same filling as the linear model since it cannot take gaps either."""
    grid = [{"min_samples_leaf": leaf, "max_features": "sqrt"} for leaf in (20, 80)]

    def __init__(self, min_samples_leaf=20, max_features="sqrt", trees=120):
        self.kw = {"min_samples_leaf": min_samples_leaf, "max_features": max_features, "n_estimators": trees}

    def fit(self, x, y, weight=None):
        from sklearn.ensemble import RandomForestClassifier
        self.middle = np.nanmedian(x, axis=0)
        self.m = RandomForestClassifier(random_state=0, n_jobs=2, **self.kw).fit(np.where(np.isnan(x), self.middle, x), y, sample_weight=weight)
        return self

    def predict(self, x):
        return self.m.predict_proba(np.where(np.isnan(x), self.middle, x))[:, 1]


class Gbm:
    """LightGBM. It handles missing readings itself, which is why the live service uses this family."""
    grid = [{"num_leaves": 7, "learning_rate": 0.08, "n_estimators": 400}, {"num_leaves": 31, "learning_rate": 0.03, "n_estimators": 400}]

    def __init__(self, num_leaves=31, learning_rate=0.05, n_estimators=300, min_child_samples=60, reg_lambda=5.0):
        self.kw = dict(num_leaves=num_leaves, learning_rate=learning_rate, n_estimators=n_estimators, min_child_samples=min_child_samples, reg_lambda=reg_lambda)

    def fit(self, x, y, weight=None):
        import lightgbm as lgb
        self.m = lgb.LGBMClassifier(random_state=0, deterministic=True, force_row_wise=True, n_jobs=2, verbose=-1, **self.kw).fit(x, y, sample_weight=weight)
        return self

    def predict(self, x):
        return self.m.predict_proba(x)[:, 1]

    def shap(self, x):
        """Exact TreeSHAP in log-odds: how much each feature moved this one decision."""
        return self.m.booster_.predict(x, pred_contrib=True, num_threads=1)
