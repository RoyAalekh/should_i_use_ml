#!/usr/bin/env python3
"""Verify frozen regression expectations with an independent Python implementation."""
from __future__ import annotations

import hashlib
import json
import math
from pathlib import Path
from typing import TypedDict, cast


class ReferencePolicy(TypedDict):
    version: str
    min_target_quality: int
    min_score: float
    baseline_cutoff: int
    require_feedback: bool
    review_shift: bool


class ReferenceModel(TypedDict):
    features: list[str]
    intercept: float
    coefficients: dict[str, float]


class ExpectedResult(TypedDict):
    policy_version: str
    state: str
    eligible_for_experiment: bool
    synthetic_score: float
    reasons: list[str]
    warnings: list[str]

ROOT = Path(__file__).resolve().parents[1]
EXPECTED_POLICY: ReferencePolicy = {
    "version": "0.1.0",
    "min_target_quality": 2,
    "min_score": 0.55,
    "baseline_cutoff": 3,
    "require_feedback": True,
    "review_shift": True,
}
LOW_ORDINAL = 1
METHOD_PRESSURE_MINIMUM = 3
MODEL_SHA256 = "72d07ff0d3b2235cb60332d0481555e8fd7fa8a3a42b82706909b08e467da585"


def evaluate(values: object, model: ReferenceModel) -> ExpectedResult:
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
        (values["target_quality"] < EXPECTED_POLICY["min_target_quality"], "target_below_minimum"),
        (EXPECTED_POLICY["require_feedback"] and values["feedback_loop"] == 0, "no_feedback"),
        (EXPECTED_POLICY["review_shift"] and values["distribution_stability"] <= LOW_ORDINAL and values["feedback_loop"] <= LOW_ORDINAL, "shift_with_sparse_feedback"),
        (values["rule_solution"] >= EXPECTED_POLICY["baseline_cutoff"], "rules_sufficient"),
        (values["sql_sufficiency"] >= EXPECTED_POLICY["baseline_cutoff"], "sql_sufficient"),
        (score < EXPECTED_POLICY["min_score"], "synthetic_score_below_threshold"),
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
        (values["data_scale"] <= LOW_ORDINAL, "small_dataset"),
        (values["distribution_stability"] <= LOW_ORDINAL, "unstable_distribution"),
        (values["ai_pressure"] >= METHOD_PRESSURE_MINIMUM, "method_pressure"),
        (values["feedback_loop"] == LOW_ORDINAL, "delayed_feedback"),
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
    model = cast(ReferenceModel, json.loads(model_bytes.decode("utf-8").split("=", 1)[1].strip().rstrip(";")))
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
