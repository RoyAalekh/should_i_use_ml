// @ts-check
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.ML_URL_STATE = api;
})(globalThis, function () {
  'use strict';

  /**
   * @param {string} search
   * @param {import('./contracts').Config} config
   * @returns {{kind: 'empty'|'invalid'|'partial'|'complete', values: import('./contracts').PartialAnswers}}
   */
  function decode(search, config) {
    const params = new URLSearchParams(search);
    /** @type {import('./contracts').PartialAnswers} */
    const values = {};
    if (!params.size) return {kind: 'empty', values};
    const allowed = new Set(/** @type {readonly string[]} */ (config.FEATURES));
    if ([...params.keys()].some(name => !allowed.has(name))) return {kind: 'invalid', values};
    for (const name of config.FEATURES) {
      const options = params.getAll(name);
      if (options.length > 1) return {kind: 'invalid', values: {}};
      if (!options.length) continue;
      const text = options[0];
      const value = Number(text);
      if (!/^\d+$/.test(text) || String(value) !== text || !Number.isInteger(value) ||
          value < config.ANSWER_SCALE.min || value > config.ANSWER_SCALE.max) {
        return {kind: 'invalid', values: {}};
      }
      values[name] = /** @type {import('./contracts').AnswerValue} */ (value);
    }
    return {kind: Object.keys(values).length === config.FEATURES.length ? 'complete' : 'partial', values};
  }

  /** @param {import('./contracts').Answers} values @param {import('./contracts').Config} config */
  function encode(values, config) {
    const params = new URLSearchParams();
    for (const name of config.FEATURES) params.set(name, String(values[name]));
    return params.toString();
  }

  return Object.freeze({decode, encode});
});
