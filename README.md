# ML experiment readiness

Ten questions for planning a supervised prediction experiment. The app checks
prerequisites, considers simpler baselines and explains the next step.

[Open the demo](https://raw.githack.com/RoyAalekh/should_i_use_ml/main/standalone.html)

## Run

Open `standalone.html`, or serve the repository with `python -m http.server 8000`.
The app uses local assets and runs offline. Shared result URLs contain the answers.

## Decisions

Rules run in this order: clarify the target, establish outcome feedback, review
unstable data with sparse feedback, consider rules or SQL, then assess an offline
experiment. The result retains every applicable reason and caution. Small datasets
and infrequent decisions remain eligible for consideration.

All answers are explicit. Missing or invalid inputs leave the result blank.
Editing an answer clears the old result. Recommendations, explanations and exports
use one immutable decision object, including its effective policy and version.

The original classifier appears as a secondary diagnostic. Its synthetic holdout
metrics measure agreement with the configured generator. Real-project validity
requires observed outcomes. Policy thresholds are documented design assumptions.

## Structure

| Files | Responsibility |
| --- | --- |
| `config/domain.json` | Feature schema, answer scale and policy defaults |
| `config.js` | Generated browser configuration |
| `contracts.d.ts`, JSDoc annotations | Checked JavaScript data contracts |
| `decision.js` | Validation, scoring and ordered decision rules |
| `content.js` | Interface copy and examples |
| `diagnostics.js`, `url-state.js` | Score explanations and URL encoding |
| `result-view.js`, `sharing.js` | Result rendering and exports |
| `app.js` | Application state and event wiring |
| `training_config.py`, `config/training.json` | Immutable training settings and original synthetic rubric |
| `train_model.py` | Dataset generation, fitting, evaluation and export |
| `build_standalone.py` | Configuration generation and portable HTML assembly |

Edit canonical JSON settings and source modules, then rebuild. Generated
`config.js` and `standalone.html` stay committed and are checked for drift.

## Checks

Use Python 3.12 and Node.js 22 or later.

```bash
python build_standalone.py
python tests/verify_fixtures.py
python scripts/check_project.py
python -m unittest discover -s tests -p 'test_*.py'
node --test tests/*.test.cjs
```

Install development tooling for JavaScript type checking:

```bash
npm ci --ignore-scripts --no-audit --no-fund
npm run typecheck
```

CI runs these checks. Python uses type annotations and runtime validation.
See `tests/README.md` for coverage and fixture provenance.

## Train the synthetic model

```bash
python -m pip install -r requirements-training.txt
python train_model.py
```

Training reads the shared feature schema and `config/training.json`. The dependency
constraints record the verified training environment. Outputs include the effective
configuration and installed package versions.

Artifacts are written to `artifacts/`. Use `--config PATH` and `--output-dir PATH`
for a separate experiment. Model promotion requires review, updated reference
fixtures and a rebuilt app. `model.js` preserves the published classifier.
