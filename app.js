// @ts-check
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.ML_APP = api;
  if (typeof document !== 'undefined' && typeof window !== 'undefined') {
    const view = root.ML_VIEW.createView({document, config: root.ML_CONFIG, content: root.ML_CONTENT,
      diagnostics: root.ML_DIAGNOSTICS, model: root.SHOULD_I_USE_ML_MODEL, engine: root.ML_DECISION,
      schedule: (callback, delay) => setTimeout(callback, delay)});
    api.createApp({model: root.SHOULD_I_USE_ML_MODEL, engine: root.ML_DECISION, config: root.ML_CONFIG,
      content: root.ML_CONTENT, urlState: root.ML_URL_STATE, sharing: root.ML_SHARING, view,
      document, location, history, clipboard: navigator.clipboard,
      prompt: (message, text) => window.prompt(message, text)}).start();
  }
})(globalThis, function () {
  'use strict';

  /** @param {import('./contracts').AppDependencies} dependencies */
  function createApp(dependencies) {
    const {model, engine, config, content, urlState, sharing, view, document, location, history, clipboard, prompt} = dependencies;
    /** @type {import('./contracts').DecisionRecord|null} */
    let currentDecision = null;
    let started = false;

    /** @param {string} message @param {boolean} [focus] */
    function invalidate(message, focus = false) {
      currentDecision = null;
      view.clearResult(message, focus);
    }

    /** @param {unknown} values @param {boolean} [scroll] */
    function evaluateAnswers(values, scroll = true) {
      try {
        const answers = engine.validateValues(values);
        const decision = engine.evaluate(answers, model);
        const record = Object.freeze({values: Object.freeze({...answers}), decision,
          title: content.states[decision.state].title});
        view.renderDecision(record, scroll);
        currentDecision = record;
        try {
          history.replaceState(null, '', location.pathname + '?' + urlState.encode(answers, config) + '#resultSection');
        } catch {
          // File URLs can restrict history updates; copy and image output remain available.
        }
        return record;
      } catch (error) {
        if (error instanceof engine.InputValidationError) {
          const supplied = values && typeof values === 'object' ? values : {};
          const missing = config.FEATURES.filter(name => !Object.prototype.hasOwnProperty.call(supplied, name));
          invalidate(missing.length ? 'Complete every answer. Missing: ' + missing.map(name => config.LABELS[name]).join(', ') + '.'
            : 'An answer is invalid. Select one option for each question.', scroll);
        } else {
          invalidate('The application could not evaluate this scenario. Check the model and policy configuration.', scroll);
        }
        return null;
      }
    }

    /** @param {boolean} undefinedTarget */
    function loadExample(undefinedTarget) {
      const positive = undefinedTarget ? config.ANSWER_SCALE.max : config.ANSWER_SCALE.max - 1;
      const negative = undefinedTarget ? config.ANSWER_SCALE.min : config.ANSWER_SCALE.min + 1;
      const values = /** @type {import('./contracts').PartialAnswers} */ (Object.fromEntries(
        config.FEATURES.map(name => [name, model.coefficients[name] > 0 ? positive : negative])));
      if (undefinedTarget) values.target_quality = config.ANSWER_SCALE.min;
      view.setAnswers(values);
      evaluateAnswers(values);
      view.setExampleLabel(undefinedTarget ? content.examples.undefinedTarget : content.examples.candidate);
    }

    async function copyResult() {
      if (!currentDecision) return;
      const text = sharing.formatText(currentDecision, content, location.href);
      try {
        if (!clipboard) throw new Error('Clipboard output is unavailable.');
        await clipboard.writeText(text);
        view.copied();
      } catch {
        prompt('Copy result:', text);
      }
    }

    function start() {
      if (started) return;
      started = true;
      try {
        engine.validateModel(model);
        engine.validatePolicy(config.DEFAULT_POLICY);
        view.initialize();
      } catch {
        invalidate('The application could not start. Check the model and policy configuration.');
        return;
      }
      view.bind({
        submit() { view.setExampleLabel(''); evaluateAnswers(view.readAnswers()); },
        change() { view.setExampleLabel(''); if (currentDecision) invalidate('Answers changed. Select Check to refresh the decision.'); },
        counterexample() { loadExample(true); }, candidate() { loadExample(false); },
        copy: copyResult,
        card() { if (currentDecision) sharing.downloadCard(document, view.getCanvas(), currentDecision, content); }
      });
      const restored = urlState.decode(location.search, config);
      if (restored.kind === 'empty') return;
      if (restored.kind === 'invalid') {
        invalidate('This link contains invalid or duplicate answers. Complete every answer to continue.');
        return;
      }
      view.setAnswers(restored.values);
      if (restored.kind === 'partial') {
        invalidate('This link is incomplete. Complete every answer before requesting a result.');
        return;
      }
      evaluateAnswers(restored.values, false);
    }

    return Object.freeze({start, evaluateAnswers, getCurrentDecision: () => currentDecision});
  }

  return Object.freeze({createApp});
});
