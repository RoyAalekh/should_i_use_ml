// @ts-check
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.ML_SHARING = api;
})(globalThis, function () {
  'use strict';

  const CARD_STYLE = Object.freeze({
    background: '#f2f2ee', ink: '#111111', accent: '#b23e20', muted: '#555550',
    margin: 60, width: 1200, height: 630, contentWidth: 1040,
    font: 'Helvetica, Arial, sans-serif'
  });

  /** @param {import('./contracts').DecisionRecord} record @param {import('./contracts').Content} content @param {string} url */
  function formatText(record, content, url) {
    const copy = content.states[record.decision.state];
    return 'ML experiment readiness\n' + copy.status + '\n' + copy.title +
      '\nNext step: ' + copy.next + '\n' + content.experimentScope +
      '\nPolicy ' + record.decision.policy_version + '. Model ' + record.decision.model_version +
      '. Synthetic diagnostic: ' + record.decision.synthetic_score.toFixed(6) +
      '\n' + content.diagnosticScope + '\n' + url;
  }

  /** @param {CanvasRenderingContext2D} context @param {string} text @param {number} x @param {number} y @param {number} maxWidth @param {number} lineHeight */
  function wrapText(context, text, x, y, maxWidth, lineHeight) {
    let line = '';
    let nextY = y;
    for (const word of text.split(' ')) {
      const candidate = line ? line + ' ' + word : word;
      if (context.measureText(candidate).width > maxWidth && line) {
        context.fillText(line, x, nextY);
        line = word;
        nextY += lineHeight;
      } else line = candidate;
    }
    if (line) context.fillText(line, x, nextY);
    return nextY + lineHeight;
  }

  /** @param {HTMLCanvasElement} canvas @param {import('./contracts').DecisionRecord} record @param {import('./contracts').Content} content */
  function drawCard(canvas, record, content) {
    canvas.width = CARD_STYLE.width;
    canvas.height = CARD_STYLE.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas output is unavailable.');
    const copy = content.states[record.decision.state];
    const x = CARD_STYLE.margin;
    context.fillStyle = CARD_STYLE.background;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = CARD_STYLE.ink;
    context.fillRect(x, 58, canvas.width - 2 * x, 2);
    context.font = `600 22px ${CARD_STYLE.font}`;
    context.fillText('ML EXPERIMENT READINESS', x, 104);
    context.fillStyle = CARD_STYLE.accent;
    context.fillText(copy.status, x, 166);
    context.fillStyle = CARD_STYLE.ink;
    context.font = `500 50px ${CARD_STYLE.font}`;
    const nextY = wrapText(context, copy.title, x, 240, CARD_STYLE.contentWidth, 58);
    context.font = `24px ${CARD_STYLE.font}`;
    wrapText(context, copy.next, x, nextY + 32, CARD_STYLE.contentWidth, 34);
    context.fillStyle = CARD_STYLE.muted;
    context.font = `18px ${CARD_STYLE.font}`;
    context.fillText(content.experimentScope, x, 550);
    context.font = `16px ${CARD_STYLE.font}`;
    context.fillText('Policy ' + record.decision.policy_version + '. ' + content.diagnosticScope, x, 585);
    return canvas;
  }

  /** @param {Document} document @param {HTMLCanvasElement} canvas @param {import('./contracts').DecisionRecord} record @param {import('./contracts').Content} content */
  function downloadCard(document, canvas, record, content) {
    drawCard(canvas, record, content);
    const link = document.createElement('a');
    link.download = 'ml-experiment-' + record.decision.state + '.png';
    link.href = canvas.toDataURL('image/png');
    link.click();
  }

  return Object.freeze({CARD_STYLE, formatText, drawCard, downloadCard});
});
