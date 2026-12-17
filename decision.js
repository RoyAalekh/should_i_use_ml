// @ts-check
(function (root) {
  'use strict';

  /** @typedef {import('./contracts').Answers} Answers */
  /** @typedef {import('./contracts').PolicyConfig} PolicyConfig */
  /** @typedef {import('./contracts').ModelArtifact} ModelArtifact */
  /** @typedef {import('./contracts').DecisionState} DecisionState */
  /** @typedef {import('./contracts').ReasonCode} ReasonCode */
  /** @typedef {import('./contracts').WarningCode} WarningCode */

  /** @type {import('./contracts').Config} */
  const config = typeof module === 'object' && module
    ? /** @type {import('./contracts').Config} */ (require('./config.js'))
    : root.ML_CONFIG;
  const {FEATURES, ANSWER_SCALE, DEFAULT_POLICY, POLICY_VERSION} = config;

  class InputValidationError extends TypeError {}
  class ModelValidationError extends TypeError {}
  class PolicyValidationError extends TypeError {}

  /** @param {unknown} value @returns {value is Record<string, unknown>} */
  function isRecord(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  /** @param {unknown} value @returns {value is import('./contracts').AnswerValue} */
  function isAnswer(value) {
    return typeof value === 'number' && Number.isInteger(value)
      && value >= ANSWER_SCALE.min && value <= ANSWER_SCALE.max;
  }

  /** @param {unknown} values @returns {Answers} */
  function validateValues(values) {
    if (!isRecord(values)) throw new InputValidationError('Answers must be a complete object.');
    const missing = FEATURES.filter(name => !Object.prototype.hasOwnProperty.call(values, name));
    const extra = Object.keys(values).filter(name => !FEATURES.some(feature => feature === name));
    if (missing.length || extra.length) {
      throw new InputValidationError('Answer keys must match the questionnaire.');
    }
    for (const name of FEATURES) {
      if (!isAnswer(values[name])) {
        throw new InputValidationError(name + ' must be an integer from ' + ANSWER_SCALE.min + ' to ' + ANSWER_SCALE.max + '.');
      }
    }
    return /** @type {Answers} */ (values);
  }

  /** @param {unknown} overrides @returns {PolicyConfig} */
  function validatePolicy(overrides) {
    if (!isRecord(overrides)) throw new PolicyValidationError('Policy settings must be an object.');
    for (const key of Object.keys(overrides)) {
      if (!Object.prototype.hasOwnProperty.call(DEFAULT_POLICY, key)) {
        throw new PolicyValidationError('Unknown policy setting: ' + key);
      }
    }
    const policy = {...DEFAULT_POLICY, ...overrides};
    for (const key of Object.keys(DEFAULT_POLICY)) {
      const setting = /** @type {keyof PolicyConfig} */ (key);
      const value = policy[setting];
      if (setting === 'min_score') {
        if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value >= 1) {
          throw new PolicyValidationError('min_score must be between zero and one.');
        }
      } else if (typeof DEFAULT_POLICY[setting] === 'boolean') {
        if (typeof value !== 'boolean') throw new PolicyValidationError('Invalid policy setting: ' + setting);
      } else if (!isAnswer(value)) {
        throw new PolicyValidationError('Invalid policy setting: ' + setting);
      }
    }
    return Object.freeze(policy);
  }

  /** @param {unknown} candidate @returns {ModelArtifact} */
  function validateModel(candidate) {
    if (!isRecord(candidate) || !Array.isArray(candidate.features)
        || candidate.features.length !== FEATURES.length
        || candidate.features.some((name, index) => name !== FEATURES[index])
        || typeof candidate.intercept !== 'number' || !Number.isFinite(candidate.intercept)
        || typeof candidate.version !== 'string' || !candidate.version) {
      throw new ModelValidationError('Model schema is invalid.');
    }
    const coefficients = candidate.coefficients;
    if (!isRecord(coefficients)) throw new ModelValidationError('Model coefficients are missing.');
    for (const name of FEATURES) {
      if (typeof coefficients[name] !== 'number' || !Number.isFinite(coefficients[name])) {
        throw new ModelValidationError('Invalid model coefficient: ' + name);
      }
    }
    const metrics = candidate.metrics;
    if (!isRecord(metrics) || !['holdout_rows', 'accuracy_0_5', 'roc_auc', 'brier', 'positive_rate']
      .every(key => typeof metrics[key] === 'number' && Number.isFinite(metrics[key]))) {
      throw new ModelValidationError('Model metrics are invalid.');
    }
    if (typeof candidate.training_rows !== 'number' || !Number.isInteger(candidate.training_rows)
        || candidate.training_rows < 0 || !Number.isInteger(metrics.holdout_rows)
        || Number(metrics.holdout_rows) < 0) {
      throw new ModelValidationError('Model row counts are invalid.');
    }
    if (typeof candidate.seed !== 'number' || !Number.isInteger(candidate.seed)
        || !['name', 'model_type', 'training_data', 'disclosure'].every(key => typeof candidate[key] === 'string')) {
      throw new ModelValidationError('Model metadata is invalid.');
    }
    return /** @type {ModelArtifact} */ (/** @type {unknown} */ (candidate));
  }

  /** @param {Answers} values @param {ModelArtifact} model @returns {number} */
  function scoreLogit(values, model) {
    return FEATURES.reduce((score, name) => score + model.coefficients[name] * values[name], model.intercept);
  }

  /** @param {number} value @returns {number} */
  function sigmoid(value) {
    return value >= 0 ? 1 / (1 + Math.exp(-value)) : Math.exp(value) / (1 + Math.exp(value));
  }

  /** @param {unknown} values @param {unknown} model @returns {number} */
  function rawScore(values, model) {
    return scoreLogit(validateValues(values), validateModel(model));
  }

  /** @param {unknown} values @param {unknown} model @returns {number} */
  function syntheticScore(values, model) {
    return sigmoid(rawScore(values, model));
  }

  /** @type {readonly {reason: ReasonCode, state: DecisionState, applies: (values: Answers, policy: PolicyConfig, score: number) => boolean}[]} */
  const RULES = Object.freeze([
    {reason: 'target_below_minimum', state: 'clarify_target', applies: (v, p) => v.target_quality < p.min_target_quality},
    {reason: 'no_feedback', state: 'design_evaluation', applies: (v, p) => p.require_feedback && v.feedback_loop === p.no_feedback_value},
    {reason: 'shift_with_sparse_feedback', state: 'review_shift', applies: (v, p) => p.review_shift && v.distribution_stability <= p.low_stability_max && v.feedback_loop <= p.sparse_feedback_max},
    {reason: 'rules_sufficient', state: 'baseline_first', applies: (v, p) => v.rule_solution >= p.baseline_cutoff},
    {reason: 'sql_sufficient', state: 'baseline_first', applies: (v, p) => v.sql_sufficiency >= p.baseline_cutoff},
    {reason: 'synthetic_score_below_threshold', state: 'baseline_first', applies: (_v, p, score) => score < p.min_score}
  ]);

  /** @type {readonly {code: WarningCode, applies: (values: Answers, policy: PolicyConfig) => boolean}[]} */
  const WARNINGS = Object.freeze([
    {code: 'small_dataset', applies: (v, p) => v.data_scale <= p.small_dataset_max},
    {code: 'unstable_distribution', applies: (v, p) => v.distribution_stability <= p.low_stability_max},
    {code: 'method_pressure', applies: (v, p) => v.ai_pressure >= p.method_pressure_min},
    {code: 'delayed_feedback', applies: (v, p) => v.feedback_loop === p.delayed_feedback_value}
  ]);

  /**
   * @param {unknown} input
   * @param {unknown} artifact
   * @param {Partial<PolicyConfig>} [overrides]
   * @returns {import('./contracts').DecisionResult}
   */
  function evaluate(input, artifact, overrides = {}) {
    const values = validateValues(input);
    const model = validateModel(artifact);
    const policy = validatePolicy(overrides);
    const score = sigmoid(scoreLogit(values, model));
    const matches = RULES.filter(rule => rule.applies(values, policy, score));
    const state = matches[0]?.state || 'experiment_candidate';
    /** @type {ReasonCode[]} */
    const reasons = matches.length ? matches.map(rule => rule.reason) : ['synthetic_score_supports_experiment'];
    const warnings = WARNINGS.filter(rule => rule.applies(values, policy)).map(rule => rule.code);
    return Object.freeze({
      policy_version: POLICY_VERSION,
      model_version: model.version,
      effective_policy: policy,
      state,
      eligible_for_experiment: state === 'experiment_candidate',
      synthetic_score: score,
      reasons: Object.freeze(reasons),
      warnings: Object.freeze(warnings)
    });
  }

  /** @type {import('./contracts').DecisionEngine} */
  const api = Object.freeze({
    FEATURES, POLICY_VERSION, DEFAULT_POLICY,
    InputValidationError, ModelValidationError, PolicyValidationError,
    validateValues, validateModel, validatePolicy, rawScore, syntheticScore, evaluate
  });
  if (typeof module === 'object' && module) module.exports = api;
  root.ML_DECISION = api;
})(globalThis);
