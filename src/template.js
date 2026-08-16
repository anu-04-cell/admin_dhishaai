'use strict';
/**
 * Filling in a message written by the office.
 *
 * Every template in the portal — the welcome email, the class-start
 * announcement, the fee receipt note — is written with {placeholders} and
 * filled per student here, so they all behave the same way and a word learnt
 * on one screen is true on the others.
 *
 * The one rule worth knowing: a line whose placeholders all came back empty is
 * dropped whole. "Next instalment: {next_due} due on {next_due_date}" is not a
 * sentence when there is nothing left to pay, and sending it with the numbers
 * missing reads as though something went wrong rather than as good news.
 */

const PLACEHOLDER = /\{(\w+)\}/g;

function fill(text, vars) {
  const lines = String(text || '').split('\n');
  const kept = [];

  for (const line of lines) {
    let seen = 0;
    let filled = 0;
    const out = line.replace(PLACEHOLDER, (whole, key) => {
      if (!Object.prototype.hasOwnProperty.call(vars, key)) return whole;
      seen++;
      const v = vars[key] == null ? '' : String(vars[key]);
      if (v !== '') filled++;
      return v;
    });
    // a line that was nothing but empty values has nothing left to say
    if (seen > 0 && filled === 0) continue;
    kept.push(out);
  }

  // filling can leave a run of blank lines where several dropped together
  return kept.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

const esc = (v) => String(v == null ? '' : v)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The same message as HTML: blank lines make paragraphs, singles break. */
function toHtml(text, style = 'font:14px/1.65 Segoe UI,Arial,sans-serif;color:#1b1b1b') {
  const body = String(text || '')
    .split(/\n{2,}/)
    .map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`)
    .join('');
  return `<div style="${style}">${body}</div>`;
}

module.exports = { fill, toHtml, esc };
