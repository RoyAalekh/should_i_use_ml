"""Load immutable settings for the synthetic training experiment."""
from __future__ import annotations

import json
import math
from dataclasses import dataclass
from pathlib import Path
from typing import cast

ROOT = Path(__file__).resolve().parent
DOMAIN_PATH = ROOT / "config" / "domain.json"
TRAINING_PATH = ROOT / "config" / "training.json"
DEFAULT_OUTPUT_DIR = ROOT / "artifacts"
ACCURACY_THRESHOLD = 0.5


@dataclass(frozen=True)
class Interaction:
    left: str
    right: str
    coefficient: float
    complement: bool


@dataclass(frozen=True)
class TrainingConfig:
    name: str
    version: str
    features: tuple[str, ...]
    answer_min: int
    answer_max: int
    n_samples: int
    seed: int
    test_fraction: float
    regularization_c: float
    max_iter: int
    noise_std: float
    intercept: float
    coefficients: tuple[tuple[str, float], ...]
    interactions: tuple[Interaction, ...]


def _object(value: object, name: str) -> dict[str, object]:
    if not isinstance(value, dict) or any(not isinstance(key, str) for key in value):
        raise ValueError(f"{name} must be an object with string keys.")
    return cast(dict[str, object], value)


def _number(value: object, name: str) -> float:
    if type(value) not in (int, float):
        raise ValueError(f"{name} must be a finite number.")
    result = float(cast(int | float, value))
    if not math.isfinite(result):
        raise ValueError(f"{name} must be a finite number.")
    return result


def _integer(value: object, name: str, minimum: int = 0) -> int:
    if type(value) is not int or cast(int, value) < minimum:
        raise ValueError(f"{name} must be an integer at least {minimum}.")
    return cast(int, value)


def _text(value: object, name: str) -> str:
    if not isinstance(value, str) or not value:
        raise ValueError(f"{name} must be a nonempty string.")
    return value


def load_training_config(
    training_path: Path = TRAINING_PATH,
    domain_path: Path = DOMAIN_PATH,
) -> TrainingConfig:
    settings = _object(json.loads(training_path.read_text(encoding="utf-8")), "training")
    domain = _object(json.loads(domain_path.read_text(encoding="utf-8")), "domain")
    required = {
        "name", "version", "n_samples", "seed", "test_fraction", "regularization_c",
        "max_iter", "noise_std", "intercept", "coefficients", "interactions",
    }
    if set(settings) != required:
        raise ValueError("Training settings must contain exactly the documented keys.")
    feature_values = domain.get("features")
    if not isinstance(feature_values, list) or not feature_values:
        raise ValueError("Domain features must be a nonempty list.")
    features = tuple(_text(value, "feature") for value in feature_values)
    if len(set(features)) != len(features):
        raise ValueError("Domain features must be unique.")
    scale = _object(domain.get("answer_scale"), "answer_scale")
    answer_min = _integer(scale.get("min"), "answer_scale.min")
    answer_max = _integer(scale.get("max"), "answer_scale.max", answer_min + 1)
    weights = _object(settings["coefficients"], "coefficients")
    if set(weights) != set(features):
        raise ValueError("Rubric coefficients must match the domain features.")
    coefficients = tuple((name, _number(weights[name], name)) for name in features)
    interaction_values = settings["interactions"]
    if not isinstance(interaction_values, list):
        raise ValueError("Interactions must be a list.")
    interactions = []
    for value in interaction_values:
        row = _object(value, "interaction")
        if set(row) != {"left", "right", "coefficient", "complement"}:
            raise ValueError(
                "Each interaction must specify both features, its coefficient and complement flag."
            )
        left = _text(row["left"], "interaction.left")
        right = _text(row["right"], "interaction.right")
        if (
            left not in features
            or right not in features
            or type(row["complement"]) is not bool
        ):
            raise ValueError("Interactions require known features and a boolean complement flag.")
        interactions.append(Interaction(
            left=left,
            right=right,
            coefficient=_number(row["coefficient"], "interaction.coefficient"),
            complement=cast(bool, row["complement"]),
        ))
    test_fraction = _number(settings["test_fraction"], "test_fraction")
    regularization_c = _number(settings["regularization_c"], "regularization_c")
    noise_std = _number(settings["noise_std"], "noise_std")
    if not 0 < test_fraction < 1 or regularization_c <= 0 or noise_std < 0:
        raise ValueError("Require 0 < test_fraction < 1, regularization_c > 0 and noise_std >= 0.")
    return TrainingConfig(
        name=_text(settings["name"], "name"),
        version=_text(settings["version"], "version"),
        features=features,
        answer_min=answer_min,
        answer_max=answer_max,
        n_samples=_integer(settings["n_samples"], "n_samples", 4),
        seed=_integer(settings["seed"], "seed"),
        test_fraction=test_fraction,
        regularization_c=regularization_c,
        max_iter=_integer(settings["max_iter"], "max_iter", 1),
        noise_std=noise_std,
        intercept=_number(settings["intercept"], "intercept"),
        coefficients=coefficients,
        interactions=tuple(interactions),
    )
