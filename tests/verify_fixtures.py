#!/usr/bin/env python3
"""Independently verify frozen JS regression fixtures with Python's stdlib.

This is an implementation-parity check, not a real-world evaluation. It never
regenerates expected outputs from the JavaScript implementation under test.
Run: python tests/verify_fixtures.py
"""
from __future__ import annotations

import hashlib
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
EXPECTED_POLICY = {
    "version": "0.1.0",
    "min_target_quality": 2,
    "min_score": 0.55,
    "baseline_cutoff": 3,
    "require_feedback": True,
    "review_shift": True,
}
MODEL_SHA256 = "72d07ff0d3b2235cb60332d0481555e8fd7fa8a3a42b82706909b08e467da585"


def evaluate(values: dict, model: dict) -> dict:
    features = model["features"]
    if not isinstance(values, dict) or set(values) != set(features):
        raise ValueError("Provide exactly the ten feature names.")
    for name in features:
        value = values[name]
        if type(value) not in (int, float) or not math.isfinite(value) or int(value) != value or not 0 <= value <= 4:
            raise ValueError("Answers must be finite numeric integers from 0 through 4.")
    z = model["intercept"] + sum(model["coefficients"][name] * values[name] for name in features)
    score = 1 / (1 + math.exp(-z)) if z >= 0 else math.exp(z) / (1 + math.exp(z))
    predicates = [
        (values["target_quality"] < 2, "target_below_minimum"),
        (values["feedback_loop"] == 0, "no_feedback"),
        (values["distribution_stability"] <= 1 and values["feedback_loop"] <= 1, "shift_with_sparse_feedback"),
        (values["rule_solution"] >= 3, "rules_sufficient"),
        (values["sql_sufficiency"] >= 3, "sql_sufficient"),
        (score < 0.55, "synthetic_score_below_threshold"),
    ]
    reasons = [reason for applies, reason in predicates if applies]
    if predicates[0][0]:
        state = "clarify_target"
    elif predicates[1][0]:
        state = "design_evaluation"
    elif predicates[2][0]:
        state = "review_shift"
    elif any(applies for applies, _ in predicates[3:]):
        state = "baseline_first"
    else:
        state = "experiment_candidate"
    warnings = [reason for applies, reason in [
        (values["data_scale"] <= 1, "small_dataset"),
        (values["distribution_stability"] <= 1, "unstable_distribution"),
        (values["ai_pressure"] >= 3, "method_pressure"),
        (values["feedback_loop"] == 1, "delayed_feedback"),
    ] if applies]
    return {
        "policy_version": EXPECTED_POLICY["version"],
        "state": state,
        "eligible_for_experiment": state == "experiment_candidate",
        "synthetic_score": score,
        "reasons": reasons or ["synthetic_score_supports_experiment"],
        "warnings": warnings,
    }


def main() -> None:
    model_bytes = (ROOT / "model.js").read_bytes()
    assert hashlib.sha256(model_bytes).hexdigest() == MODEL_SHA256, "Model changed; review and update reference fixtures explicitly."
    model = json.loads(model_bytes.decode("utf-8").split("=", 1)[1].strip().rstrip(";"))
    fixtures = json.loads((ROOT / "tests/fixtures/decision_cases.json").read_text(encoding="utf-8"))
    assert fixtures["policy"] == EXPECTED_POLICY
    assert len(fixtures["valid_cases"]) == 220
    assert len(fixtures["invalid_cases"]) == 8
    for row in fixtures["valid_cases"]:
        actual = evaluate(row["input"], model)
        expected = row["expected"].copy()
        assert math.isclose(actual.pop("synthetic_score"), expected.pop("synthetic_score"), rel_tol=0, abs_tol=1e-12), row["case_id"]
        assert actual == expected, row["case_id"]
    for row in fixtures["invalid_cases"]:
        try:
            evaluate(row["input"], model)
        except ValueError:
            pass
        else:
            raise AssertionError("Invalid fixture accepted: " + row["case_id"])
    print("Python reference verified 220 valid and 8 invalid regression fixtures.")


if __name__ == "__main__":
    main()
