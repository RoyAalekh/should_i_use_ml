/* Auditable policy for supervised-prediction experiment triage.
 * The original model is a synthetic diagnostic, not a probability of project success.
 * Policy thresholds are design assumptions, not empirically validated cutoffs.
 */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.ML_DECISION = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const FEATURES = Object.freeze([
    'data_scale', 'prediction_repetition', 'target_quality', 'pattern_complexity',
    'rule_solution', 'generalization_need', 'feedback_loop', 'sql_sufficiency',
    'ai_pressure', 'distribution_stability'
  ]);
  const POLICY_VERSION = '0.1.0';
  const DEFAULT_POLICY = Object.freeze({
    min_target_quality: 2,
    min_score: 0.55,
    baseline_cutoff: 3,
    require_feedback: true,
    review_shift: true
  });

  function validateValues(values) {
    if (!values || typeof values !== 'object' || Array.isArray(values)) {
      throw new TypeError('Answers must be an object containing all ten fields.');
    }
    const keys = Object.keys(values);
    const missing = FEATURES.filter(name => !Object.prototype.hasOwnProperty.call(values, name));
    const extra = keys.filter(name => !FEATURES.includes(name));
    if (missing.length || extra.length) {
      throw new TypeError('Answer all ten questions; unexpected fields are not accepted.' +
        (missing.length ? ' Missing: ' + missing.join(', ') + '.' : '') +
        (extra.length ? ' Unexpected: ' + extra.join(', ') + '.' : ''));
    }
    for (const name of FEATURES) {
      const value = values[name];
      if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isInteger(value) || value < 0 || value > 4) {
        throw new TypeError(name + ' must be an integer answer from 0 to 4.');
      }
    }
    return values;
  }

  function validatePolicy(overrides) {
    if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) {
      throw new TypeError('Policy configuration must be an object.');
    }
    for (const key of Object.keys(overrides)) {
      if (!Object.prototype.hasOwnProperty.call(DEFAULT_POLICY, key)) throw new TypeError('Unknown policy setting: ' + key);
    }
    const policy = Object.assign({}, DEFAULT_POLICY, overrides);
    for (const key of ['min_target_quality', 'baseline_cutoff']) {
      if (!Number.isInteger(policy[key]) || policy[key] < 0 || policy[key] > 4) throw new TypeError('Invalid policy setting: ' + key);
    }
    if (typeof policy.min_score !== 'number' || !Number.isFinite(policy.min_score) || policy.min_score <= 0 || policy.min_score >= 1) {
      throw new TypeError('min_score must be finite and strictly between 0 and 1.');
    }
    for (const key of ['require_feedback', 'review_shift']) {
      if (typeof policy[key] !== 'boolean') throw new TypeError('Invalid policy setting: ' + key);
    }
    return policy;
  }

  function validateModel(model) {
    if (!model || !Array.isArray(model.features) || model.features.length !== FEATURES.length ||
        model.features.some((name, i) => name !== FEATURES[i]) || !Number.isFinite(model.intercept)) {
      throw new TypeError('Model does not match the ten-question schema.');
    }
    for (const name of FEATURES) {
      if (!model.coefficients || !Number.isFinite(model.coefficients[name])) throw new TypeError('Missing or invalid model coefficient: ' + name);
    }
  }

  function rawScore(values, model) {
    validateValues(values);
    validateModel(model);
    return FEATURES.reduce((z, name) => z + model.coefficients[name] * values[name], model.intercept);
  }

  function syntheticScore(values, model) {
    const z = rawScore(values, model);
    return z >= 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z));
  }

  function evaluate(values, model, overrides = {}) {
    validateValues(values);
    const policy = validatePolicy(overrides);
    const score = syntheticScore(values, model);
    const reasons = [];
    const warnings = [];
    if (values.target_quality < policy.min_target_quality) reasons.push('target_below_minimum');
    if (policy.require_feedback && values.feedback_loop === 0) reasons.push('no_feedback');
    if (policy.review_shift && values.distribution_stability <= 1 && values.feedback_loop <= 1) reasons.push('shift_with_sparse_feedback');
    if (values.rule_solution >= policy.baseline_cutoff) reasons.push('rules_sufficient');
    if (values.sql_sufficiency >= policy.baseline_cutoff) reasons.push('sql_sufficient');
    if (score < policy.min_score) reasons.push('synthetic_score_below_threshold');

    let state;
    if (reasons.includes('target_below_minimum')) state = 'clarify_target';
    else if (reasons.includes('no_feedback')) state = 'design_evaluation';
    else if (reasons.includes('shift_with_sparse_feedback')) state = 'review_shift';
    else if (reasons.includes('rules_sufficient') || reasons.includes('sql_sufficient') || reasons.includes('synthetic_score_below_threshold')) state = 'baseline_first';
    else state = 'experiment_candidate';

    if (!reasons.length) reasons.push('synthetic_score_supports_experiment');
    if (values.data_scale <= 1) warnings.push('small_dataset');
    if (values.distribution_stability <= 1) warnings.push('unstable_distribution');
    if (values.ai_pressure >= 3) warnings.push('method_pressure');
    if (values.feedback_loop === 1) warnings.push('delayed_feedback');
    return {
      policy_version: POLICY_VERSION,
      state,
      eligible_for_experiment: state === 'experiment_candidate',
      synthetic_score: score,
      reasons,
      warnings
    };
  }

  return Object.freeze({FEATURES, POLICY_VERSION, DEFAULT_POLICY, validateValues, rawScore, syntheticScore, evaluate});
});
