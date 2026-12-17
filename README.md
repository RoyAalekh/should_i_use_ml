# Should I use ML?

Ten questions to help choose the next step for a supervised prediction problem.
The app checks prerequisites, considers simpler alternatives, and explains when
a bounded offline experiment may be worth trying.

<a href="https://raw.githack.com/RoyAalekh/should_i_use_ml/main/standalone.html">
  <img src="./preview.svg" width="280" alt="Preview of Should I use ML?">
</a>

[Open the demo](https://raw.githack.com/RoyAalekh/should_i_use_ml/main/standalone.html)

## Run it

Open `standalone.html` directly, or serve the repository:

```bash
python -m http.server 8000
```

Then open `http://localhost:8000`. The website has no runtime dependencies and
does not send answers to a server. Generated result URLs contain the answers;
copying or sharing a link shares those answers.

## How the recommendation works

The app returns an action, with all applicable reasons and additional cautions.
Rules are evaluated in this order:

| Condition | Next step |
| --- | --- |
| The target is absent or inconsistently defined | Clarify what you want to predict and how to evaluate it |
| Outcomes will never be observed | Design an evaluation procedure |
| Data changes substantially and outcome feedback is sparse | Review temporal validation and monitoring |
| Rules or SQL already solve most of the problem | Measure the simpler baseline and the remaining gap |
| Prerequisites pass and the synthetic score reaches 0.55 | Consider a bounded offline experiment against a baseline |
| Otherwise | Establish baseline evidence first |

Small datasets, infrequent decisions, and delayed outcomes are not automatic
exclusions. In particular, fewer than 100 rows does not mean no useful data.
The questionnaire is scoped to supervised prediction; clustering and other
unsupervised objectives need a different evaluation plan. No action approves
production deployment.

`decision.js` contains the pure scoring and policy functions. One decision
object drives the result, reasons, next action, copied text, and image card.
Policy version `0.1.0` uses a minimum target-quality rating of 2, a baseline
sufficiency cutoff of 3, and a synthetic-score threshold of 0.55. These are
explicit design choices, not empirically validated optimal thresholds.
Programmatic callers can pass validated overrides to `ML_DECISION.evaluate`;
retain the effective configuration alongside any custom-policy result.

All ten answers must be supplied explicitly. Missing or invalid answers do not
become middle values. Partial, malformed, duplicate, or unknown URL inputs do
not produce a recommendation. Editing a response invalidates the old result.

## What the synthetic score means

The original logistic regression was fitted on 9,000 simulated cases, with a
3,000-case synthetic holdout. The original model remains in `model.js` as an
inspectable diagnostic. Its score and contributions appear in an expandable
section, separately from the recommendation.

**The score is not a probability of real project success.** Synthetic holdout
metrics measure agreement with the assumptions in `train_model.py`; they do
not establish whether those assumptions describe actual project value. The
policy also has not been validated on real project outcomes.

A regression case makes this distinction concrete: target quality 0, all
other positive-weight answers 4, and negative-weight answers 0 produce a
synthetic score of `0.9992528674035113`. The app returns **Define the target**,
regardless of that score. Use the undefined-target example in the demo to
inspect it.

## Test and build

Use Node.js 22 or later for the dependency-free regression tests:

```bash
node --test tests/*.test.cjs
```

Rebuild the portable demo after changing the HTML, styles, model, policy,
application, or favicon:

```bash
python build_standalone.py
```

The automated checks cover the target regression, every action state, invalid
inputs, reason ordering, consistent result/share/card behavior, URL restoration,
and Python/JavaScript parity fixtures. See `tests/README.md` for fixture checks.
The app integration tests execute the actual scripts against a DOM adapter;
they do not replace browser layout or accessibility testing.

## Original model training

```bash
python -m pip install numpy scikit-learn
python train_model.py
```

Training writes to ignored `artifacts/`; it does not silently replace the
published model or change the policy. Review any new weights and their behavior
before promoting them to `model.js`, then rebuild and run the tests. The frozen
model and parity checks deliberately require review when the model changes.

## Files

- `index.html` and `styles.css`: questionnaire and result layout
- `decision.js`: input validation, synthetic scoring, and next-step policy
- `app.js`: interface, explanation, links, and sharing
- `model.js`: original synthetic classifier
- `train_model.py`: original synthetic generator and fitting code
- `build_standalone.py`: portable demo builder
- `standalone.html`: generated single-file demo, intentionally committed
- `tests/`: policy, app integration, and cross-language regression checks
