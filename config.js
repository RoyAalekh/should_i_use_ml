// @ts-check
// Generated from config/domain.json.
(function () {
  'use strict';
  /** @type {import('./contracts').FeatureName[]} */
  const features = [
  "data_scale",
  "prediction_repetition",
  "target_quality",
  "pattern_complexity",
  "rule_solution",
  "generalization_need",
  "feedback_loop",
  "sql_sufficiency",
  "ai_pressure",
  "distribution_stability"
];
  /** @type {import('./contracts').Config} */
  const config = Object.freeze({
    FEATURES: Object.freeze(features),
    LABELS: Object.freeze({
  "data_scale": "Amount of data",
  "prediction_repetition": "Decision frequency",
  "target_quality": "Target clarity",
  "pattern_complexity": "Pattern complexity",
  "rule_solution": "Simple rules",
  "generalization_need": "New cases",
  "feedback_loop": "Outcome feedback",
  "sql_sufficiency": "Simple analysis",
  "ai_pressure": "Pressure to use ML",
  "distribution_stability": "Future data"
}),
    ANSWER_SCALE: Object.freeze({
  "min": 0,
  "max": 4,
  "reference": 2
}),
    DEFAULT_POLICY: Object.freeze({
  "min_target_quality": 2,
  "min_score": 0.55,
  "baseline_cutoff": 3,
  "require_feedback": true,
  "review_shift": true,
  "no_feedback_value": 0,
  "low_stability_max": 1,
  "sparse_feedback_max": 1,
  "small_dataset_max": 1,
  "method_pressure_min": 3,
  "delayed_feedback_value": 1
}),
    POLICY_VERSION: "0.1.0"
  });
  if (typeof module === 'object' && module) module.exports = config;
  globalThis.ML_CONFIG = config;
})();
