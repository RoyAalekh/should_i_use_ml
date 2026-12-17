# Regression checks

Run from the repository root with Node.js 22 and Python 3.12 or later:

```bash
python tests/verify_fixtures.py
python build_standalone.py
node --test tests/*.test.cjs
```

No npm or Python packages are needed for these checks. The workflow runs the
same checks and requires the checked-in standalone build to match the sources.

`decision.test.cjs` checks the undefined-target regression, prerequisite ordering,
retention of every applicable reason, strict input validation, relevant exceptions,
the preserved model and Python/JavaScript parity. Missing fixtures fail the suite.

`app_integration.test.cjs` executes the real app scripts against a small DOM
adapter. It checks form handling, consistent verdict/share/card text, stale-result
invalidation, shared URLs and local document anchors. These are logic and wiring
tests; they do not constitute a browser layout or accessibility review.

## Frozen reference cases

`fixtures/decision_cases.json` contains 20 designed edge cases, 200 fixed random
cases and 8 invalid cases. The random input vectors were generated with NumPy
`default_rng(3731)` in the Python audit. Expected outputs came from its independent
Python policy implementation. The file records the source commit, model hash,
policy configuration and generation seed.

`verify_fixtures.py` recalculates every expected result with an independent,
dependency-free Python reference using the checked-in input vectors. It preserves
the original cases and checks scores to an absolute tolerance of 1e-12. A change
to the model or policy requires an explicit review of both reference implementations
and expected outputs; the test runner never rewrites expectations automatically.

These fixtures are synthetic regression checks. They do not represent observed
project outcomes or establish the real-world usefulness of the decision policy.
