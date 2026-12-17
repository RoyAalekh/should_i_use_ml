#!/usr/bin/env python3
"""Train and export the synthetic diagnostic classifier."""
from __future__ import annotations

import argparse
import json
import platform
from collections.abc import Sequence
from dataclasses import asdict
from importlib.metadata import version
from pathlib import Path
from typing import TypedDict

import numpy as np
from numpy.typing import NDArray
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, brier_score_loss, roc_auc_score
from sklearn.model_selection import train_test_split

from training_config import (
    ACCURACY_THRESHOLD,
    DEFAULT_OUTPUT_DIR,
    ROOT,
    TRAINING_PATH,
    TrainingConfig,
    load_training_config,
)

FeatureMatrix = NDArray[np.float64]
ScoreVector = NDArray[np.float64]
TargetVector = NDArray[np.int64]


class EvaluationMetrics(TypedDict):
    holdout_rows: int
    accuracy_0_5: float
    roc_auc: float
    brier: float
    positive_rate: float


class ModelArtifact(TypedDict):
    name: str
    version: str
    model_type: str
    training_data: str
    training_rows: int
    seed: int
    features: list[str]
    intercept: float
    coefficients: dict[str, float]
    metrics: EvaluationMetrics
    environment: dict[str, str]
    training_configuration: dict[str, object]
    disclosure: str


def sigmoid(values: ScoreVector) -> ScoreVector:
    with np.errstate(over="ignore"):
        return 1.0 / (1.0 + np.exp(-values))


def generate_dataset(config: TrainingConfig) -> tuple[FeatureMatrix, TargetVector]:
    rng = np.random.default_rng(config.seed)
    features = rng.integers(
        config.answer_min, config.answer_max + 1,
        size=(config.n_samples, len(config.features)),
    ).astype(np.float64)
    columns = {name: features[:, index] for index, name in enumerate(config.features)}
    logits = np.full(config.n_samples, config.intercept, dtype=np.float64)
    # Preserve the original arithmetic and random draw order for reproducibility.
    for name, coefficient in config.coefficients:
        logits += coefficient * columns[name]
    for interaction in config.interactions:
        left, right = columns[interaction.left], columns[interaction.right]
        if interaction.complement:
            left, right = config.answer_max - left, config.answer_max - right
        logits += interaction.coefficient * left * right
    logits += rng.normal(0, config.noise_std, size=config.n_samples)
    targets = rng.binomial(1, sigmoid(logits)).astype(np.int64)
    return features, targets


def fit_model(
    features: FeatureMatrix, targets: TargetVector, config: TrainingConfig,
) -> LogisticRegression:
    model = LogisticRegression(
        C=config.regularization_c, max_iter=config.max_iter, random_state=config.seed,
    )
    return model.fit(features, targets)


def evaluate_model(
    model: LogisticRegression,
    features: FeatureMatrix,
    targets: TargetVector,
    positive_rate: float,
) -> EvaluationMetrics:
    probabilities = model.predict_proba(features)[:, 1]
    predictions = probabilities >= ACCURACY_THRESHOLD
    return {
        "holdout_rows": len(targets),
        "accuracy_0_5": float(accuracy_score(targets, predictions)),
        "roc_auc": float(roc_auc_score(targets, probabilities)),
        "brier": float(brier_score_loss(targets, probabilities)),
        "positive_rate": positive_rate,
    }


def build_artifact(
    config: TrainingConfig,
    model: LogisticRegression,
    metrics: EvaluationMetrics,
    training_rows: int,
) -> ModelArtifact:
    environment = {name: version(name) for name in (
        "numpy", "scikit-learn", "scipy", "joblib", "threadpoolctl",
    )}
    environment["python"] = platform.python_version()
    return {
        "name": config.name,
        "version": config.version,
        "model_type": "logistic_regression",
        "training_data": "synthetic_project_scenarios",
        "training_rows": training_rows,
        "seed": config.seed,
        "features": list(config.features),
        "intercept": float(model.intercept_[0]),
        "coefficients": {
            name: float(model.coef_[0, index])
            for index, name in enumerate(config.features)
        },
        "metrics": metrics,
        "environment": environment,
        "training_configuration": asdict(config),
        "disclosure": (
            "Synthetic holdout metrics measure agreement with the configured simulation. "
            "Real-project usefulness requires observed outcomes."
        ),
    }


def train(config: TrainingConfig) -> ModelArtifact:
    features, targets = generate_dataset(config)
    x_train, x_test, y_train, y_test = train_test_split(
        features, targets, test_size=config.test_fraction,
        random_state=config.seed, stratify=targets,
    )
    model = fit_model(x_train, y_train, config)
    metrics = evaluate_model(model, x_test, y_test, float(targets.mean()))
    return build_artifact(config, model, metrics, len(x_train))


def write_artifact(artifact: ModelArtifact, output_dir: Path) -> None:
    if output_dir.resolve() == ROOT:
        raise ValueError("Choose a separate artifact directory to preserve the published model.")
    output_dir.mkdir(parents=True, exist_ok=True)
    serialized = json.dumps(artifact, indent=2)
    (output_dir / "model.json").write_text(serialized + "\n", encoding="utf-8")
    (output_dir / "model.js").write_text(
        "window.SHOULD_I_USE_ML_MODEL = " + serialized + ";\n", encoding="utf-8",
    )


def main(argv: Sequence[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", type=Path, default=TRAINING_PATH)
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT_DIR)
    args = parser.parse_args(argv)
    artifact = train(load_training_config(args.config))
    write_artifact(artifact, args.output_dir)
    print(json.dumps(artifact["metrics"], indent=2))


if __name__ == "__main__":
    main()
