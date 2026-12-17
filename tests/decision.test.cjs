/* Run from the repository root: node --test tests/*.test.cjs */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const engine = require('../decision.js');
const config = require('../config.js');
const diagnostics = require('../diagnostics.js');
const content = require('../content.js');
const context = {window: {}};
vm.runInNewContext(fs.readFileSync(path.join(root, 'model.js'), 'utf8'), context);
const model = context.window.SHOULD_I_USE_ML_MODEL;
const middle = () => Object.fromEntries(engine.FEATURES.map(name => [name, 2]));
const favorable = () => Object.fromEntries(engine.FEATURES.map(name => [name, model.coefficients[name] > 0 ? 4 : 0]));

test('reported counterexample remains inspectable but cannot become an experiment endorsement', () => {
  const values = favorable(); values.target_quality = 0;
  const result = engine.evaluate(values, model);
  assert(result.synthetic_score > 0.9992 && result.synthetic_score < 0.9993);
  assert.equal(result.state, 'clarify_target');
  assert.equal(result.eligible_for_experiment, false);
  assert.deepEqual(result.reasons, ['target_below_minimum']);
});

test('ambiguous target is also a prerequisite; clear favorable input is a candidate', () => {
  const values = favorable(); values.target_quality = 1;
  assert.equal(engine.evaluate(values, model).state, 'clarify_target');
  values.target_quality = 2;
  assert.equal(engine.evaluate(values, model).state, 'experiment_candidate');
});

test('all applicable reasons are kept in priority order', () => {
  const values = middle();
  Object.assign(values, {target_quality: 0, feedback_loop: 0, distribution_stability: 0, rule_solution: 4, sql_sufficiency: 4});
  const result = engine.evaluate(values, model);
  assert.equal(result.state, 'clarify_target');
  assert.deepEqual(result.reasons, [
    'target_below_minimum', 'no_feedback', 'shift_with_sparse_feedback',
    'rules_sufficient', 'sql_sufficient', 'synthetic_score_below_threshold'
  ]);
});

test('feedback and shift states precede simpler-solution and score checks', () => {
  const values = favorable(); values.feedback_loop = 0;
  assert.equal(engine.evaluate(values, model).state, 'design_evaluation');
  values.feedback_loop = 1; values.distribution_stability = 1;
  assert.equal(engine.evaluate(values, model).state, 'review_shift');
  values.distribution_stability = 4; values.rule_solution = 3;
  assert.equal(engine.evaluate(values, model).state, 'baseline_first');
});

test('small data and rare decisions do not impose an automatic block', () => {
  for (const name of ['data_scale', 'prediction_repetition']) {
    const values = favorable(); values[name] = 0;
    assert.equal(engine.evaluate(values, model).state, 'experiment_candidate');
  }
  const result = engine.evaluate({...favorable(), data_scale: 0}, model);
  assert(result.warnings.includes('small_dataset'));
});

test('delayed outcomes alone are a warning; warnings retain deterministic order', () => {
  const result = engine.evaluate({...favorable(), data_scale: 1, distribution_stability: 1, ai_pressure: 3, feedback_loop: 1}, model);
  assert.deepEqual(result.warnings, ['small_dataset', 'unstable_distribution', 'method_pressure', 'delayed_feedback']);
  assert.equal(engine.evaluate({...favorable(), feedback_loop: 1}, model).state, 'experiment_candidate');
});

test('missing, extra, fractional, string, boolean, nonfinite and out-of-range inputs are rejected', () => {
  for (const bad of [undefined, null, [], 'answers']) assert.throws(() => engine.evaluate(bad, model), TypeError);
  const missing = middle(); delete missing.target_quality;
  assert.throws(() => engine.evaluate(missing, model), TypeError);
  assert.throws(() => engine.evaluate({...middle(), extra: 1}, model), TypeError);
  for (const bad of [-1, 5, 2.5, '2', true, false, null, NaN, Infinity, -Infinity]) {
    assert.throws(() => engine.evaluate({...middle(), target_quality: bad}, model), TypeError);
  }
});

test('policy overrides are explicit and validated without mutating defaults', () => {
  const values = {...favorable(), target_quality: 1};
  const before = JSON.stringify(values);
  assert.equal(engine.evaluate(values, model, {min_target_quality: 1}).state, 'experiment_candidate');
  assert.equal(engine.evaluate(values, model).state, 'clarify_target');
  assert.equal(JSON.stringify(values), before);
  for (const overrides of [{min_score: NaN}, {min_score: 0}, {min_score: 1}, {min_score: 2}, {min_target_quality: true}, {require_feedback: 1}, {unknown: true}]) {
    assert.throws(() => engine.evaluate(values, model, overrides), TypeError);
  }
});

test('score respects each coefficient direction on the ordinal domain', () => {
  for (const name of engine.FEATURES) {
    let previous = engine.syntheticScore({...middle(), [name]: 0}, model);
    for (let value = 1; value <= 4; value++) {
      const current = engine.syntheticScore({...middle(), [name]: value}, model);
      assert((current - previous) * model.coefficients[name] >= 0, name);
      previous = current;
    }
  }
});

test('centered contributions reconstruct raw logit including the reference intercept', () => {
  const values = {...favorable(), target_quality: 0};
  const result = diagnostics.describe(values, model, engine, config);
  const reconstructed = result.referenceLogit + result.entries.reduce((sum, item) => sum + item.contribution, 0);
  assert(Math.abs(reconstructed - result.rawLogit) < 1e-12);
  assert.equal(result.score, engine.syntheticScore(values, model));
  assert(result.equation.includes('0.999252867'));
});

test('results retain the effective policy and model version without mutable defaults', () => {
  const defaults = engine.evaluate(favorable(), model);
  const custom = engine.evaluate(favorable(), model, {min_score: 0.7, small_dataset_max: 0});
  assert.equal(custom.model_version, model.version);
  assert.equal(custom.effective_policy.min_score, 0.7);
  assert.equal(custom.effective_policy.small_dataset_max, 0);
  assert.equal(defaults.effective_policy.min_score, 0.55);
  for (const object of [config, config.FEATURES, config.DEFAULT_POLICY, custom, custom.effective_policy, custom.reasons, custom.warnings]) {
    assert(Object.isFrozen(object));
  }
  assert.throws(() => { custom.effective_policy.min_score = 0.1; }, TypeError);
});

test('input, model and policy failures have distinct error classes', () => {
  assert.throws(() => engine.evaluate({}, model), engine.InputValidationError);
  assert.throws(() => engine.evaluate(favorable(), {...model, coefficients: {}}), engine.ModelValidationError);
  assert.throws(() => engine.evaluate(favorable(), model, {min_score: -1}), engine.PolicyValidationError);
});

test('every fixture result has complete state, reason and warning copy', () => {
  const fixtures = JSON.parse(fs.readFileSync(path.join(root, 'tests/fixtures/decision_cases.json'), 'utf8'));
  for (const row of fixtures.valid_cases) {
    const result = engine.evaluate(row.input, model);
    for (const field of ['status', 'title', 'description', 'next']) assert(content.states[result.state][field]);
    for (const reason of result.reasons) assert(content.reasons[reason]);
    for (const warning of result.warnings) assert(content.warnings[warning]);
  }
});

test('published model is byte-identical and standalone embeds current source', () => {
  const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');
  assert.equal(crypto.createHash('sha256').update(read('model.js')).digest('hex'),
    '72d07ff0d3b2235cb60332d0481555e8fd7fa8a3a42b82706909b08e467da585');
  const standalone = read('standalone.html');
  for (const name of ['config.js', 'model.js', 'decision.js', 'content.js', 'diagnostics.js', 'url-state.js', 'result-view.js', 'sharing.js', 'app.js']) {
    assert(standalone.includes(read(name)), name);
  }
  assert(!/<script src=/.test(standalone));
  const index = read('index.html');
  assert(!/\bchecked\b/.test(index));
  assert(!/chance ML is worth trying|P\(ML\)|playful estimate/.test(index + read('app.js')));
});

test('Python and JavaScript agree on all checked-in parity fixtures', () => {
  const filename = path.join(root, 'tests/fixtures/decision_cases.json');
  assert(fs.existsSync(filename), 'Required parity fixtures are missing: tests/fixtures/decision_cases.json');
  const fixtures = JSON.parse(fs.readFileSync(filename, 'utf8'));
  const cases = Array.isArray(fixtures) ? fixtures : (fixtures.valid_cases || fixtures.cases);
  assert(Array.isArray(cases), 'Expected cross-language fixture cases');
  assert.equal(cases.length, 220, 'Expected all 20 named and 200 random cross-language examples');
  assert.equal(fixtures.invalid_cases.length, 8, 'Expected all eight malformed-input fixtures');
  for (const fixture of cases) {
    const actual = engine.evaluate(fixture.input, model);
    assert(Math.abs(actual.synthetic_score - fixture.expected.synthetic_score) < 1e-12, fixture.case_id);
    const frozenFields = Object.keys(fixture.expected).filter(key => key !== 'synthetic_score');
    const select = object => Object.fromEntries(frozenFields.map(key => [key, object[key]]));
    assert.deepEqual(select(actual), select(fixture.expected), fixture.case_id);
    assert.equal(actual.model_version, model.version);
    assert.deepEqual(actual.effective_policy, engine.DEFAULT_POLICY);
  }
  for (const fixture of fixtures.invalid_cases || []) {
    assert.throws(() => engine.evaluate(fixture.input, model), TypeError, fixture.case_id);
  }
});
