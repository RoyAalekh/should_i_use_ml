'use strict';
/*
 * Execute the actual browser scripts against a small DOM adapter.
 * These tests verify wiring and output contracts; they are not layout/rendering
 * tests and do not substitute for a real-browser accessibility or visual review.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');

class Element {
  constructor(id = '', classes = '') {
    this.id = id; this.textContent = ''; this.innerHTML = '';
    this.children = []; this.style = {}; this.dataset = {};
    this.listeners = new Map(); this.classes = new Set(classes.split(/\s+/).filter(Boolean));
    this.classList = {
      add: name => this.classes.add(name),
      remove: name => this.classes.delete(name),
      contains: name => this.classes.has(name),
      toggle: (name, force) => {
        const add = force === undefined ? !this.classes.has(name) : force;
        if (add) this.classes.add(name); else this.classes.delete(name);
      }
    };
  }
  addEventListener(type, listener) { this.listeners.set(type, listener); }
  async emit(type) {
    const fn = this.listeners.get(type);
    if (fn) return fn({target: this, preventDefault() {}});
  }
  replaceChildren() { this.children = []; }
  appendChild(item) { this.children.push(item); }
  scrollIntoView() { this.scrolled = true; }
  focus() { this.focused = true; }
  showModal() { this.open = true; }
  close() { this.open = false; }
}

function boot(search = '') {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const elements = {};
  for (const match of html.matchAll(/<[^>]*\bid="([^"]+)"[^>]*>/g)) {
    const classes = /\bclass="([^"]+)"/.exec(match[0]);
    elements[match[1]] = new Element(match[1], classes ? classes[1] : '');
  }
  const inputs = [...html.matchAll(/<input[^>]+>/g)].map(match => {
    const input = new Element();
    input.name = /name="([^"]+)"/.exec(match[0])[1];
    input.value = /value="([^"]+)"/.exec(match[0])[1];
    input._checked = /\bchecked\b/.test(match[0]);
    Object.defineProperty(input, 'checked', {
      get() { return input._checked; },
      set(value) {
        if (value) inputs.filter(other => other.name === input.name).forEach(other => { other._checked = false; });
        input._checked = value;
      }
    });
    return input;
  });
  const queryInput = selector => {
    const name = /name="([^"]+)"/.exec(selector)[1];
    const value = /value="([^"]+)"/.exec(selector);
    return inputs.find(input => input.name === name && (value ? input.value === value[1] : input.checked)) || null;
  };
  elements.mlForm.querySelector = queryInput;
  const drawing = [];
  const downloaded = [];
  elements.shareCanvas.width = 1200; elements.shareCanvas.height = 630;
  elements.shareCanvas.getContext = () => ({
    fillRect() {},
    fillText(text) { drawing.push(text); },
    measureText(text) { return {width: text.length * 12}; }
  });
  elements.shareCanvas.toDataURL = () => 'data:image/png;base64,TEST';
  const document = {
    querySelector: selector => elements[selector.slice(1)] || null,
    createElement: tag => {
      const element = new Element();
      if (tag === 'a') element.click = () => downloaded.push({download: element.download, href: element.href});
      return element;
    }
  };
  const location = {pathname: '/standalone.html', search, href: 'file:///standalone.html' + search};
  const context = {
    document, location, URLSearchParams,
    history: {replaceState(_state, _title, next) { location.href = 'file://' + next; }},
    navigator: {clipboard: {async writeText(text) { context.copiedText = text; }}},
    setTimeout() {}, prompt(_title, text) { context.promptText = text; }
  };
  context.window = context;
  vm.createContext(context);
  for (const filename of ['model.js', 'decision.js', 'app.js']) {
    vm.runInContext(fs.readFileSync(path.join(root, filename), 'utf8'), context, {filename});
  }
  return {context, elements, inputs, drawing, downloaded};
}

test('fresh form abstains, missing answers display an error, and no middle values are invented', async () => {
  const {context, elements, inputs} = boot();
  assert.equal(inputs.filter(input => input.checked).length, 0);
  assert(elements.resultSection.classList.contains('hidden'));
  await elements.mlForm.emit('submit');
  assert.equal(context.__lastDecision, null);
  assert.match(elements.formError.textContent, /Answer all ten/);
  assert(elements.formError.focused);
  assert.equal(inputs.filter(input => input.checked).length, 0);
});

test('undefined-target example drives verdict, primary reason, copy and image from the same decision', async () => {
  const {context, elements, inputs, drawing, downloaded} = boot();
  await elements.counterexampleBtn.emit('click');
  assert.equal(inputs.filter(input => input.checked).length, 10);
  assert.equal(context.__lastDecision.decision.state, 'clarify_target');
  assert.equal(elements.resultSection.dataset.state, 'clarify_target');
  assert.equal(elements.stamp.textContent, 'DEFINE THE TARGET');
  assert.match(elements.primaryReason.textContent, /target is undefined/);
  assert.match(elements.exampleLabel.textContent, /Loaded example/);
  assert.equal(elements.probability.textContent, '0.999253');
  assert(!elements.resultSection.classList.contains('hidden'));
  assert(context.location.href.endsWith('#resultSection'));
  await elements.shareBtn.emit('click');
  assert.match(context.copiedText, /DEFINE THE TARGET/);
  assert.match(context.copiedText, /not validated on real project outcomes/);
  assert(!/chance|PROBABLY YES|100%/.test(context.copiedText));
  await elements.cardBtn.emit('click');
  assert(drawing.includes('DEFINE THE TARGET'));
  assert(drawing.join(' ').includes('Clarify what you want to predict.'));
  assert(!drawing.some(text => /100%|chance|PROBABLY YES|0\.999/.test(text)));
  assert.equal(downloaded[0].download, 'should-i-use-ml-clarify_target.png');
});

test('editing an answer clears the old decision and prevents sharing a stale result', async () => {
  const {context, elements} = boot();
  await elements.counterexampleBtn.emit('click');
  await elements.mlForm.emit('change');
  assert.equal(context.__lastDecision, null);
  assert(elements.resultSection.classList.contains('hidden'));
  await elements.shareBtn.emit('click');
  assert.equal(context.copiedText, undefined);
  assert.match(elements.formError.textContent, /Check to refresh/);
});

test('candidate example is explicitly an offline comparison, never deployment approval', async () => {
  const {context, elements} = boot();
  await elements.candidateBtn.emit('click');
  assert.equal(context.__lastDecision.decision.state, 'experiment_candidate');
  assert.equal(elements.stamp.textContent, 'OFFLINE EXPERIMENT');
  assert.match(elements.verdictCopy.textContent, /baseline/);
  await elements.shareBtn.emit('click');
  assert.match(context.copiedText, /does not authorize deployment/);
  assert.match(context.copiedText, /OFFLINE EXPERIMENT/);
});

test('complete shared inputs restore an evaluated decision', () => {
  const initial = boot();
  const values = Object.fromEntries(initial.context.ML_DECISION.FEATURES.map(name => [name, 2]));
  const search = '?' + new URLSearchParams(values).toString();
  const {context, inputs, elements} = boot(search);
  assert(context.__lastDecision);
  assert.equal(inputs.filter(input => input.checked).length, 10);
  assert(!elements.resultSection.classList.contains('hidden'));
});

test('partial shared inputs preserve only supplied answers and abstain', () => {
  const {context, inputs, elements} = boot('?target_quality=0');
  assert.equal(context.__lastDecision, null);
  assert.equal(inputs.filter(input => input.checked).length, 1);
  assert.match(elements.formError.textContent, /incomplete/);
  assert(elements.resultSection.classList.contains('hidden'));
});

test('invalid, duplicate and unknown URL fields abstain without restoring misleading inputs', () => {
  for (const search of ['?target_quality=-1', '?target_quality=0&target_quality=4', '?unknown=2', '?target_quality=NaN']) {
    const {context, inputs, elements} = boot(search);
    assert.equal(context.__lastDecision, null);
    assert.equal(inputs.filter(input => input.checked).length, 0);
    assert.match(elements.formError.textContent, /invalid or duplicate/);
  }
});


test('brand stays inside the standalone document and result anchor exists', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /class="brand" href="#quizSection"/);
  assert.match(html, /id="quizSection"/);
  assert.match(html, /id="resultSection"/);
});
