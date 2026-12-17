// @ts-check
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.ML_CONTENT = api;
})(globalThis, function () {
  'use strict';

  /** @type {Record<import('./contracts').ReasonCode, string>} */
  const reasons = {
    target_below_minimum: 'The target needs a shared, observable definition and an evaluation objective.',
    no_feedback: 'Define how outcomes or independently reviewed labels will be collected for evaluation.',
    shift_with_sparse_feedback: 'Changing data and delayed feedback require a time-based evaluation and review plan.',
    rules_sufficient: 'Measure the remaining errors and costs of the available rule-based solution.',
    sql_sufficient: 'Establish the performance of the available query, dashboard or calculation.',
    synthetic_score_below_threshold: 'The synthetic diagnostic falls below the configured experiment threshold. Measure a baseline and review the remaining gap.',
    synthetic_score_supports_experiment: 'The prerequisites pass and the synthetic diagnostic reaches the configured threshold. Compare an offline model with a baseline.'
  };

  /** @type {Record<import('./contracts').WarningCode, string>} */
  const warnings = {
    small_dataset: 'Review effective sample size, label quality, class balance and uncertainty.',
    unstable_distribution: 'Evaluate later periods and realistic distribution shifts. Define review triggers.',
    method_pressure: 'Agree on the decision, baseline and acceptance criteria before choosing a method.',
    delayed_feedback: 'Specify the outcome horizon and track unresolved outcomes separately.'
  };

  /** @type {Record<import('./contracts').DecisionState, {status: string, title: string, description: string, next: string}>} */
  const states = {
    clarify_target: {
      status: 'DEFINE THE TARGET', title: 'Define a measurable prediction target.',
      description: 'The target needs a shared definition before an offline experiment can be assessed.',
      next: 'Specify the prediction unit, observable outcome, time horizon and success metric. Resolve label disagreements, then reassess.'
    },
    design_evaluation: {
      status: 'PLAN EVALUATION', title: 'Define how outcomes will be measured.',
      description: 'An experiment needs evidence for evaluating predictions and later model behavior.',
      next: 'Identify outcome data or independently reviewed labels. Specify the evaluation, monitoring and review process.'
    },
    review_shift: {
      status: 'REVIEW CHANGING DATA', title: 'Plan for change and delayed outcomes.',
      description: 'Changing data and sparse feedback require an explicit validation plan.',
      next: 'Use time-based validation. Specify the outcome delay, stress tests, review triggers and fallback behavior.'
    },
    baseline_first: {
      status: 'MEASURE A BASELINE', title: 'Measure the simplest credible solution.',
      description: 'Measure the available rule, query or calculation and identify the remaining performance gap.',
      next: 'Measure baseline errors, workload and decision costs. Define an improvement threshold for an ML comparison.'
    },
    experiment_candidate: {
      status: 'OFFLINE EXPERIMENT', title: 'Plan a controlled comparison.',
      description: 'The policy prerequisites pass. An offline comparison can assess incremental value against a baseline.',
      next: 'Define the split, baseline, metric, error costs and acceptance criteria. Compare a simple model with the baseline and report uncertainty.'
    }
  };

  for (const copy of Object.values(states)) Object.freeze(copy);

  return Object.freeze({
    reasons: Object.freeze(reasons), warnings: Object.freeze(warnings), states: Object.freeze(states),
    noWarnings: 'No additional warnings under this policy. External project validity remains unmeasured.',
    diagnosticScope: 'Synthetic diagnostic only. External project validity remains unmeasured.',
    experimentScope: 'Supervised prediction triage. Offline evaluation planning.',
    examples: Object.freeze({
      undefinedTarget: 'Example: undefined target with the remaining answers maximizing the synthetic score.',
      candidate: 'Example: clear target, available feedback and a gap beyond simple baselines.'
    })
  });
});
