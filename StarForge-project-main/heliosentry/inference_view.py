"""Read-only information for the journey. The forecaster remains authoritative."""
import logging

import numpy as np

from .explain import DESCR

log = logging.getLogger(__name__)


def _branches(node):
    """Keep the topology and leaf IDs of one real tree, without its weights."""
    if "leaf_index" in node:
        return node["leaf_index"]
    return [_branches(node["left_child"]), _branches(node["right_child"])]


def describe(fc):
    """Static data from the already loaded artifacts, sent once in /api/model."""
    if fc.kind != "ens_lr_mono":
        return None
    try:
        tree = fc.model.dump_model(num_iteration=1)
        return {
            "features": [{"name": name, "label": DESCR.get(name, (name,))[0]}
                         for name in fc.features],
            "tree_count": fc.model.num_trees(),
            "constrained": sum(bool(v) for v in tree["monotone_constraints"]),
            "first_tree": _branches(tree["tree_info"][0]["tree_structure"]),
            "isotonic": np.column_stack((fc.cal.X_thresholds_, fc.cal.y_thresholds_)).tolist(),
        }
    except Exception:
        log.exception("Could not describe the deployed ensemble")
        return None


def inspect_prediction(fc, X, probability):
    """Read the members on the exact row used in this cycle, never per HTTP request.

    Keep this optional inspection independent of Forecaster.predict. Suppress the
    trace if the two-member recipe stops reproducing the published forecast.
    """
    if fc.kind != "ens_lr_mono":
        return None
    try:
        row = X[fc.features]
        tree = float(fc.model.predict(row)[0])
        logistic = float(fc.lr.predict_proba(row)[0, 1])
        raw = (tree + logistic) / 2
        if not np.isclose(fc.cal.predict([raw])[0], probability, atol=1e-12, rtol=0):
            raise ValueError("inference trace disagrees with the calibrated result")
        leaf = fc.model.predict(row, pred_leaf=True, num_iteration=1)
        return {
            "lightgbm": tree, "logistic": logistic, "raw": raw,
            "first_leaf": int(np.asarray(leaf).ravel()[0]),
            "values": [float(v) if np.isfinite(v) else None for v in row.iloc[0]],
            "standardized": fc.lr[:-1].transform(row)[0].tolist(),
        }
    except Exception:
        log.exception("Inference details unavailable, retaining the original forecast")
        return None
