(() => {
  'use strict';
  const MODEL = window.SHOULD_I_USE_ML_MODEL;
  const ENGINE = window.ML_DECISION;
  if (!MODEL || !ENGINE) throw new Error('The model or decision policy is missing.');

  const LABELS = {
    data_scale: 'Amount of data', prediction_repetition: 'Decision frequency',
    target_quality: 'Target clarity', pattern_complexity: 'Pattern complexity',
    rule_solution: 'Simple rules', generalization_need: 'New cases',
    feedback_loop: 'Outcome feedback', sql_sufficiency: 'Simple analysis',
    ai_pressure: 'Pressure to use ML', distribution_stability: 'Future data'
  };
  const REASON_COPY = {
    target_below_minimum: 'The target is undefined or people define it differently. Agree on an observable outcome and an evaluation objective.',
    no_feedback: 'No future outcomes are expected. Design a way to evaluate the model or an alternative source of evidence before recommending an experiment.',
    shift_with_sparse_feedback: 'Future data may change while feedback arrives slowly. Define a time-based evaluation and a plan for delayed outcomes.',
    rules_sufficient: 'Simple rules reportedly solve most of the task. Measure their remaining errors and costs first.',
    sql_sufficient: 'SQL, a dashboard, or a calculation may already solve the task. Establish that baseline before adding a model.',
    synthetic_score_below_threshold: 'The synthetic model score is below this policy’s experiment threshold. Start with a baseline; this is a policy choice, not evidence that ML cannot help.',
    synthetic_score_supports_experiment: 'The prerequisite checks pass and the synthetic score reaches this policy’s experiment threshold. Test incremental value against a baseline.'
  };
  const WARNING_COPY = {
    small_dataset: 'Small dataset: useful signal may still exist. Check effective sample size, label quality and uncertainty; row count alone does not decide suitability.',
    unstable_distribution: 'Changing data: evaluate on later periods or realistic shifts, and define how you will detect degradation.',
    method_pressure: 'Method pressure: agree on the decision, baseline and acceptance criteria before choosing an algorithm.',
    delayed_feedback: 'Delayed outcomes: use an appropriate outcome horizon and avoid treating unresolved cases as negative labels.'
  };
  const STATE_COPY = {
    clarify_target: {
      status: 'DEFINE THE TARGET', title: 'Clarify what you want to predict.',
      copy: 'The target needs a shared definition before this questionnaire can recommend a supervised ML experiment.',
      next: 'Write the prediction unit, observable outcome, time horizon and success metric. Resolve disagreements about the label, then reassess.'
    },
    design_evaluation: {
      status: 'PLAN EVALUATION', title: 'Make the outcome measurable.',
      copy: 'This policy pauses an experiment recommendation until there is a credible way to assess the model and its later behavior.',
      next: 'Identify how you will obtain outcomes, independently reviewed labels or other evaluation evidence. Decide what monitoring and review will be possible.'
    },
    review_shift: {
      status: 'REVIEW CHANGING DATA', title: 'Plan for change and delayed evidence.',
      copy: 'Changing data and sparse feedback need an explicit validation plan. A high synthetic score cannot supply that plan.',
      next: 'Use time-based validation, specify the outcome delay, and define stress tests, review triggers and fallback behavior.'
    },
    baseline_first: {
      status: 'MEASURE A BASELINE', title: 'Start with the simplest credible solution.',
      copy: 'Measure the rule, query, calculation or other baseline first. A model is worth comparing when a meaningful gap remains.',
      next: 'Measure baseline errors, workload and decision costs. Set a useful improvement threshold before testing ML.'
    },
    experiment_candidate: {
      status: 'OFFLINE EXPERIMENT', title: 'A controlled comparison is reasonable.',
      copy: 'The policy checks pass. Run an offline experiment against a clear baseline and measure its incremental value before making any deployment decision.',
      next: 'Predefine the split, baseline, metric, error costs and acceptance criteria. Compare a simple model with the baseline and report uncertainty.'
    }
  };

  const $ = selector => document.querySelector(selector);
  const form = $('#mlForm');
  const resultSection = $('#resultSection');
  const quizSection = $('#quizSection');
  const formError = $('#formError');

  function valuesFromForm() {
    const values = {};
    for (const name of ENGINE.FEATURES) {
      const input = form.querySelector('input[name="' + name + '"]:checked');
      if (input) values[name] = Number(input.value);
    }
    return values;
  }

  function setValues(values) {
    for (const name of ENGINE.FEATURES) {
      const input = form.querySelector('input[name="' + name + '"][value="' + values[name] + '"]');
      if (input) input.checked = true;
    }
  }

  function clearResult(message) {
    window.__lastDecision = null;
    resultSection.classList.add('hidden');
    formError.textContent = message;
    formError.classList.toggle('hidden', !message);
  }

  function appendList(selector, items, fallback) {
    const list = $(selector);
    list.replaceChildren();
    if (!items.length) {
      const item = document.createElement('li');
      item.textContent = fallback;
      list.appendChild(item);
      return;
    }
    for (const text of items) {
      const item = document.createElement('li');
      item.textContent = text;
      list.appendChild(item);
    }
  }

  function centeredContributions(values) {
    return ENGINE.FEATURES.map(name => ({
      name, value: values[name], contribution: MODEL.coefficients[name] * (values[name] - 2)
    })).sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution));
  }

  function renderContributions(values) {
    const entries = centeredContributions(values);
    const maxAbs = Math.max(...entries.map(x => Math.abs(x.contribution)), 0.01);
    const make = entry => {
      const negative = entry.contribution < 0;
      const width = Math.max(2, Math.abs(entry.contribution) / maxAbs * 100);
      return '<div class="evidence-item' + (negative ? ' negative' : '') + '">' +
        '<div class="evidence-head"><b>' + LABELS[entry.name] + '</b><span>' +
        (negative ? '' : '+') + entry.contribution.toFixed(3) + '</span></div>' +
        '<div class="evidence-bar"><i style="width:' + width + '%"></i></div>' +
        '<div class="evidence-note">Answer ' + entry.value + ' compared with the reference answer 2; change in model log-odds.</div></div>';
    };
    const positive = entries.filter(x => x.contribution > 0);
    const negative = entries.filter(x => x.contribution < 0);
    $('#forEvidence').innerHTML = positive.length ? positive.map(make).join('') : '<p class="tiny">No positive contribution relative to the reference answers.</p>';
    $('#againstEvidence').innerHTML = negative.length ? negative.map(make).join('') : '<p class="tiny">No negative contribution relative to the reference answers.</p>';
  }

  function equation(values) {
    const reference = Object.fromEntries(ENGINE.FEATURES.map(name => [name, 2]));
    const baseline = ENGINE.rawScore(reference, MODEL);
    const parts = ENGINE.FEATURES.map(name =>
      MODEL.coefficients[name].toFixed(6) + ' * (' + values[name] + ' - 2)  // ' + LABELS[name]);
    return 'Reference logit (all answers = 2): ' + baseline.toFixed(6) +
      '\n\nz = reference logit + centered contributions\n  = ' + baseline.toFixed(6) +
      '\n  + ' + parts.join('\n  + ') +
      '\n  = ' + ENGINE.rawScore(values, MODEL).toFixed(6) +
      '\n\nSynthetic model score = sigmoid(z)\n  = ' + ENGINE.syntheticScore(values, MODEL).toFixed(9) +
      '\n\nThis is not a calibrated probability of project success.\nContributions explain the fitted score, not causal effects or policy gates.';
  }

  function updateUrl(values) {
    const params = new URLSearchParams();
    for (const name of ENGINE.FEATURES) params.set(name, String(values[name]));
    try { history.replaceState(null, '', location.pathname + '?' + params.toString() + '#resultSection'); } catch (_) {}
  }

  function shareText(record) {
    const copy = STATE_COPY[record.decision.state];
    return 'Should I use ML?\n' + copy.status + '\n' + copy.title +
      '\nNext step: ' + copy.next +
      '\nSupervised prediction triage. Offline evaluation only; this does not authorize deployment.' +
      '\nPolicy ' + record.decision.policy_version + '. Synthetic diagnostic score: ' +
      record.decision.synthetic_score.toFixed(6) + '; not validated on real project outcomes.\n' + location.href;
  }

  function render(values, scroll = true) {
    let decision;
    try {
      decision = ENGINE.evaluate(values, MODEL);
    } catch (error) {
      const missing = ENGINE.FEATURES.filter(name => !Object.prototype.hasOwnProperty.call(values, name));
      clearResult(missing.length
        ? 'Answer all ten questions. Still needed: ' + missing.map(name => LABELS[name]).join(', ') + '.'
        : 'One or more answers is invalid. Choose one option for each question and check again.');
      if (scroll) formError.focus();
      return;
    }
    const copy = STATE_COPY[decision.state];
    formError.classList.add('hidden');
    formError.textContent = '';
    $('#stamp').textContent = copy.status;
    $('#verdictTitle').textContent = copy.title;
    $('#verdictCopy').textContent = copy.copy;
    $('#nextStep').textContent = copy.next;
    $('#policyVersion').textContent = 'Policy ' + decision.policy_version;
    $('#primaryReason').textContent = REASON_COPY[decision.reasons[0]];
    appendList('#reasonList', decision.reasons.map(code => REASON_COPY[code]), '');
    appendList('#warningList', decision.warnings.map(code => WARNING_COPY[code]), 'No additional warnings under this policy. This does not establish real-world suitability.');
    $('#probability').textContent = decision.synthetic_score.toFixed(6);
    $('#meterFill').style.width = (decision.synthetic_score * 100) + '%';
    $('#diagnosticSummary').textContent = 'Inspect the synthetic model score and its contributions';
    $('#equation').textContent = equation(values);
    renderContributions(values);
    resultSection.dataset.state = decision.state;
    resultSection.classList.remove('hidden');
    updateUrl(values);
    window.__lastDecision = {values: Object.assign({}, values), decision, title: copy.title};
    if (scroll) resultSection.scrollIntoView({behavior: 'smooth', block: 'start'});
  }

  function loadUrl() {
    const params = new URLSearchParams(location.search);
    if (!params.size) return;
    const invalid = [...params.keys()].filter(name => !ENGINE.FEATURES.includes(name));
    const values = {};
    let invalidValue = false;
    for (const name of ENGINE.FEATURES) {
      const options = params.getAll(name);
      if (options.length > 1) invalidValue = true;
      if (options.length === 1 && /^[0-4]$/.test(options[0])) values[name] = Number(options[0]);
      else if (options.length) invalidValue = true;
    }
    if (invalid.length || invalidValue) {
      clearResult('This link contains invalid or duplicate answers. Choose all ten answers to continue.');
      return;
    }
    setValues(values);
    if (Object.keys(values).length !== ENGINE.FEATURES.length) {
      clearResult('This link is incomplete. Complete all ten answers before requesting a result.');
      return;
    }
    render(values, false);
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    $('#exampleLabel').textContent = '';
    render(valuesFromForm());
  });
  form.addEventListener('change', () => {
    $('#exampleLabel').textContent = '';
    if (window.__lastDecision) clearResult('Answers changed. Select Check to refresh the decision.');
  });
  $('#editBtn').addEventListener('click', () => quizSection.scrollIntoView({behavior: 'smooth'}));

  $('#counterexampleBtn').addEventListener('click', () => {
    const values = Object.fromEntries(ENGINE.FEATURES.map(name => [name, MODEL.coefficients[name] > 0 ? 4 : 0]));
    values.target_quality = 0;
    setValues(values);
    render(values);
    $('#exampleLabel').textContent = 'Loaded example: undefined target with all other answers favoring the model score.';
  });
  $('#candidateBtn').addEventListener('click', () => {
    const values = Object.fromEntries(ENGINE.FEATURES.map(name => [name, MODEL.coefficients[name] > 0 ? 3 : 1]));
    setValues(values);
    render(values);
    $('#exampleLabel').textContent = 'Loaded illustrative example: clear target, available feedback and a gap beyond simple baselines.';
  });

  $('#shareBtn').addEventListener('click', async () => {
    const record = window.__lastDecision;
    if (!record) return;
    const text = shareText(record);
    try {
      await navigator.clipboard.writeText(text);
      const button = $('#shareBtn');
      button.textContent = 'Copied';
      setTimeout(() => { button.textContent = 'Copy result'; }, 1500);
    } catch (_) { window.prompt('Copy result:', text); }
  });

  function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
    let line = '';
    let yy = y;
    for (const word of text.split(' ')) {
      const test = line ? line + ' ' + word : word;
      if (ctx.measureText(test).width > maxWidth && line) {
        ctx.fillText(line, x, yy); line = word; yy += lineHeight;
      } else line = test;
    }
    if (line) ctx.fillText(line, x, yy);
    return yy + lineHeight;
  }

  $('#cardBtn').addEventListener('click', () => {
    const record = window.__lastDecision;
    if (!record) return;
    const copy = STATE_COPY[record.decision.state];
    const canvas = $('#shareCanvas');
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#f2f2ee'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#111111'; ctx.fillRect(60, 58, 1080, 2);
    ctx.font = '600 22px Helvetica, Arial, sans-serif'; ctx.fillText('SHOULD I USE ML?', 60, 104);
    ctx.fillStyle = '#b23e20'; ctx.font = '600 22px Helvetica, Arial, sans-serif';
    ctx.fillText(copy.status, 60, 166);
    ctx.fillStyle = '#111111'; ctx.font = '500 50px Helvetica, Arial, sans-serif';
    const nextY = wrapText(ctx, copy.title, 60, 240, 1040, 58);
    ctx.font = '24px Helvetica, Arial, sans-serif';
    wrapText(ctx, copy.next, 60, nextY + 32, 1040, 34);
    ctx.fillStyle = '#555550'; ctx.font = '18px Helvetica, Arial, sans-serif';
    ctx.fillText('Supervised prediction triage. Offline evaluation only.', 60, 550);
    ctx.font = '16px Helvetica, Arial, sans-serif';
    ctx.fillText('Policy ' + record.decision.policy_version + '. No validated forecast of project success.', 60, 585);
    const link = document.createElement('a');
    link.download = 'should-i-use-ml-' + record.decision.state + '.png';
    link.href = canvas.toDataURL('image/png');
    link.click();
  });

  const dialog = $('#aboutDialog');
  $('#aboutBtn').addEventListener('click', () => dialog.showModal());
  $('#closeDialog').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  const metrics = MODEL.metrics;
  $('#metrics').innerHTML = [
    ['Synthetic ROC AUC', metrics.roc_auc.toFixed(3)],
    ['Synthetic accuracy', (metrics.accuracy_0_5 * 100).toFixed(1) + '%'],
    ['Synthetic holdout rows', metrics.holdout_rows.toLocaleString()]
  ].map(item => '<div class="metric"><b>' + item[1] + '</b><span>' + item[0] + '</span></div>').join('');
  loadUrl();
})();
