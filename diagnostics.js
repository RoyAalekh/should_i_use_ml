// @ts-check
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.ML_DIAGNOSTICS = api;
})(globalThis, function () {
  'use strict';

  /**
   * @param {import('./contracts').Answers} values
   * @param {import('./contracts').ModelArtifact} model
   * @param {import('./contracts').DecisionEngine} engine
   * @param {import('./contracts').Config} config
   */
  function describe(values, model, engine, config) {
    const reference = config.ANSWER_SCALE.reference;
    const baselineAnswers = /** @type {import('./contracts').Answers} */ (
      Object.fromEntries(config.FEATURES.map(name => [name, reference])));
    const referenceLogit = engine.rawScore(baselineAnswers, model);
    const rawLogit = engine.rawScore(values, model);
    const score = engine.syntheticScore(values, model);
    const entries = config.FEATURES.map(name => ({
      name, label: config.LABELS[name], value: values[name],
      contribution: model.coefficients[name] * (values[name] - reference)
    })).sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution));
    const parts = config.FEATURES.map(name =>
      `${model.coefficients[name].toFixed(6)} * (${values[name]} - ${reference})  // ${config.LABELS[name]}`);
    const equation = `Reference logit (all answers = ${reference}): ${referenceLogit.toFixed(6)}` +
      `\n\nz = reference logit + centered contributions\n  = ${referenceLogit.toFixed(6)}` +
      '\n  + ' + parts.join('\n  + ') + `\n  = ${rawLogit.toFixed(6)}` +
      `\n\nSynthetic diagnostic = sigmoid(z)\n  = ${score.toFixed(9)}` +
      '\n\nContributions describe changes in the fitted log-odds. External project validity remains unmeasured.';
    return {reference, referenceLogit, rawLogit, score, entries, equation};
  }

  return Object.freeze({describe});
});
