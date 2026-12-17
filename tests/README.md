# Regression checks

Run from the repository root with Python 3.12 and Node.js 22 or later:

```bash
python tests/verify_fixtures.py
python build_standalone.py
python scripts/check_project.py
python -m unittest discover -s tests -p 'test_*.py'
node --test tests/*.test.cjs
```

For JavaScript type checking, install the locked development dependency with
`npm ci --ignore-scripts --no-audit --no-fund`, then run `npm run typecheck`.

## Coverage

Policy tests cover prerequisite ordering, all applicable reasons, input validation,
explicit overrides, the undefined-target regression and synthetic score behavior.
App tests cover form handling, URL restoration, stale results, and consistent
recommendation text across the interface, copied text and image export.

The app integration suite uses a DOM adapter. Browser layout and accessibility
require browser testing. Build checks verify required assets and generated files.
Project checks enforce local runtime assets and content conventions.

## Frozen reference cases

`fixtures/decision_cases.json` contains 20 designed cases, 200 fixed random cases
and 8 invalid cases. The random vectors use NumPy `default_rng(3731)`. Expected
outputs came from an independent Python policy implementation. Fixture metadata
records the source commit, model hash, policy configuration and generation seed.

`verify_fixtures.py` checks the frozen inputs and expected outputs with Python's
standard library. Model or policy changes require explicit reference review.
The test runner preserves the stored expectations. Synthetic regression cases
establish implementation behavior; real-project usefulness requires outcome data.
