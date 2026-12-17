// @ts-check
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.ML_VIEW = api;
})(globalThis, function () {
  'use strict';

  const COPY_FEEDBACK_MS = 1500;

  /** @param {import('./contracts').ViewDependencies} dependencies */
  function createView(dependencies) {
    const {document, config, content, diagnostics, model, engine, schedule} = dependencies;

    /** @param {string} selector */
    function element(selector) {
      const node = document.querySelector(selector);
      if (!node) throw new Error('Required page element is missing: ' + selector);
      return /** @type {HTMLElement} */ (node);
    }

    const form = element('#mlForm');
    const result = element('#resultSection');
    const error = element('#formError');

    /** @returns {import('./contracts').PartialAnswers} */
    function readAnswers() {
      /** @type {import('./contracts').PartialAnswers} */
      const answers = {};
      for (const name of config.FEATURES) {
        const input = /** @type {HTMLInputElement|null} */ (form.querySelector(`input[name="${name}"]:checked`));
        if (input) answers[name] = /** @type {import('./contracts').AnswerValue} */ (Number(input.value));
      }
      return answers;
    }

    /** @param {import('./contracts').PartialAnswers} answers */
    function setAnswers(answers) {
      for (const name of config.FEATURES) {
        const input = /** @type {HTMLInputElement|null} */ (form.querySelector(`input[name="${name}"][value="${answers[name]}"]`));
        if (input) input.checked = true;
      }
    }

    /** @param {string} message @param {boolean} [focus] */
    function clearResult(message, focus = false) {
      result.classList.add('hidden');
      error.textContent = message;
      error.classList.toggle('hidden', !message);
      if (focus) error.focus();
    }

    /** @param {string} selector @param {readonly string[]} items @param {string} fallback */
    function renderList(selector, items, fallback) {
      const list = element(selector);
      list.replaceChildren();
      for (const text of items.length ? items : [fallback]) {
        const item = document.createElement('li');
        item.textContent = text;
        list.appendChild(item);
      }
    }

    /** @param {ReturnType<import('./contracts').Diagnostics['describe']>} diagnostic */
    function renderContributions(diagnostic) {
      const maxAbs = Math.max(...diagnostic.entries.map(entry => Math.abs(entry.contribution)), Number.EPSILON);
      for (const [selector, positive] of /** @type {const} */ ([['#forEvidence', true], ['#againstEvidence', false]])) {
        const list = element(selector);
        list.replaceChildren();
        const entries = diagnostic.entries.filter(entry => positive ? entry.contribution > 0 : entry.contribution < 0);
        if (!entries.length) {
          const empty = document.createElement('p');
          empty.className = 'tiny';
          empty.textContent = `No ${positive ? 'positive' : 'negative'} contribution relative to the reference answers.`;
          list.appendChild(empty);
        }
        for (const entry of entries) {
          const item = document.createElement('div');
          item.className = 'evidence-item' + (positive ? '' : ' negative');
          const heading = document.createElement('div');
          heading.className = 'evidence-head';
          const label = document.createElement('b');
          label.textContent = entry.label;
          const value = document.createElement('span');
          value.textContent = (positive ? '+' : '') + entry.contribution.toFixed(3);
          heading.appendChild(label);
          heading.appendChild(value);
          const bar = document.createElement('div');
          bar.className = 'evidence-bar';
          const fill = document.createElement('i');
          fill.style.width = Math.abs(entry.contribution) / maxAbs * 100 + '%';
          bar.appendChild(fill);
          const note = document.createElement('div');
          note.className = 'evidence-note';
          note.textContent = `Answer ${entry.value}; reference ${diagnostic.reference}; change in fitted log-odds.`;
          item.appendChild(heading);
          item.appendChild(bar);
          item.appendChild(note);
          list.appendChild(item);
        }
      }
    }

    /** @param {import('./contracts').DecisionRecord} record @param {boolean} [scroll] */
    function renderDecision(record, scroll = true) {
      const {values, decision} = record;
      const copy = content.states[decision.state];
      error.classList.add('hidden');
      error.textContent = '';
      element('#stamp').textContent = copy.status;
      element('#verdictTitle').textContent = copy.title;
      element('#verdictCopy').textContent = copy.description;
      element('#nextStep').textContent = copy.next;
      element('#policyVersion').textContent = `Policy ${decision.policy_version} · Model ${decision.model_version}`;
      element('#primaryReason').textContent = content.reasons[decision.reasons[0]];
      renderList('#reasonList', decision.reasons.map(code => content.reasons[code]), '');
      renderList('#warningList', decision.warnings.map(code => content.warnings[code]), content.noWarnings);
      element('#probability').textContent = decision.synthetic_score.toFixed(6);
      element('#meterFill').style.width = decision.synthetic_score * 100 + '%';
      const diagnostic = diagnostics.describe(values, model, engine, config);
      element('#equation').textContent = diagnostic.equation;
      renderContributions(diagnostic);
      result.dataset.state = decision.state;
      result.classList.remove('hidden');
      if (scroll) result.scrollIntoView({behavior: 'smooth', block: 'start'});
    }

    function initialize() {
      const policy = config.DEFAULT_POLICY;
      const checks = [`target quality ≥ ${policy.min_target_quality}`];
      if (policy.require_feedback) checks.push(`feedback above ${policy.no_feedback_value}`);
      if (policy.review_shift) checks.push(`review stability ≤ ${policy.low_stability_max} with feedback ≤ ${policy.sparse_feedback_max}`);
      checks.push(`baseline first when rules or SQL reach ${policy.baseline_cutoff}`);
      checks.push(`synthetic experiment threshold ${policy.min_score}`);
      element('#policySummary').textContent = `Policy ${config.POLICY_VERSION}: ${checks.join('; ')}. Thresholds are design assumptions.`;
      element('#trainingSummary').textContent = `The logistic regression was fitted to ${model.training_rows.toLocaleString()} synthetic scenarios and evaluated on ${model.metrics.holdout_rows.toLocaleString()} from the same generator. These metrics measure agreement with synthetic labels.`;
      element('#questionCount').textContent = config.FEATURES.length + ' QUESTIONS';
      element('#referenceSummary').textContent = `Contributions describe changes in fitted log-odds relative to all answers being ${config.ANSWER_SCALE.reference}.`;
      const metrics = element('#metrics');
      metrics.replaceChildren();
      for (const [name, value] of [
        ['Synthetic ROC AUC', model.metrics.roc_auc.toFixed(3)],
        ['Synthetic accuracy', (model.metrics.accuracy_0_5 * 100).toFixed(1) + '%'],
        ['Synthetic holdout rows', model.metrics.holdout_rows.toLocaleString()]
      ]) {
        const item = document.createElement('div');
        item.className = 'metric';
        const number = document.createElement('b');
        number.textContent = value;
        const label = document.createElement('span');
        label.textContent = name;
        item.appendChild(number);
        item.appendChild(label);
        metrics.appendChild(item);
      }
    }

    /** @param {import('./contracts').ViewHandlers} handlers */
    function bind(handlers) {
      form.addEventListener('submit', event => { event.preventDefault(); handlers.submit(); });
      form.addEventListener('change', handlers.change);
      element('#counterexampleBtn').addEventListener('click', handlers.counterexample);
      element('#candidateBtn').addEventListener('click', handlers.candidate);
      element('#shareBtn').addEventListener('click', handlers.copy);
      element('#cardBtn').addEventListener('click', handlers.card);
      element('#editBtn').addEventListener('click', () => element('#quizSection').scrollIntoView({behavior: 'smooth'}));
      const dialog = /** @type {HTMLDialogElement} */ (element('#aboutDialog'));
      element('#aboutBtn').addEventListener('click', () => dialog.showModal());
      element('#closeDialog').addEventListener('click', () => dialog.close());
      dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
    }

    function copied() {
      const button = element('#shareBtn');
      button.textContent = 'Copied';
      schedule(() => { button.textContent = 'Copy result'; }, COPY_FEEDBACK_MS);
    }

    return Object.freeze({readAnswers, setAnswers, clearResult, renderDecision, initialize, bind, copied,
      /** @param {string} text */
      setExampleLabel(text) { element('#exampleLabel').textContent = text; },
      getCanvas() { return /** @type {HTMLCanvasElement} */ (element('#shareCanvas')); }
    });
  }

  return Object.freeze({createView, COPY_FEEDBACK_MS});
});
