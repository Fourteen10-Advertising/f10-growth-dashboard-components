/**
 * Test harness: boots the real framework files in a jsdom page, the way a
 * dashboard's index.html loads them (classic scripts sharing one global scope),
 * with a fixed clock and a fake BigQuery proxy behind window.fetch.
 *
 * Not a test file itself (CI runs test/*.test.js only); required by tests and by
 * tools/make-golden.js.
 */
'use strict';
// Pin the time zone before anything creates a Date, so dates render the same on
// every machine and in CI.
process.env.TZ = 'UTC';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..', '..');
const NOW = '2026-11-18T10:00:00Z';
const FILES = ['f10-growth-core.js', 'f10-growth-shell.js'];

/* Shape rows the way the bq Netlify function returns them (BigQuery REST):
   { schema: { fields: [{ name }] }, rows: [{ f: [{ v }] }] }, values as strings. */
function toBQ(rows) {
  const fields = [];
  rows.forEach((r) => Object.keys(r).forEach((k) => { if (!fields.includes(k)) fields.push(k); }));
  return {
    schema: { fields: fields.map((name) => ({ name })) },
    rows: rows.map((r) => ({ f: fields.map((k) => ({ v: r[k] == null ? null : String(r[k]) })) })),
  };
}

/**
 * boot(opts) -> { window, document, run, queries, settle, click, change }
 *   opts.srcDir   directory holding the framework files (default: this repo)
 *   opts.route    (sql) => rows for the fake BigQuery proxy (default: no rows)
 *   opts.onQuery  (sql, window) => void, called on every proxy request
 *   opts.delay    (sql) => ms before that request answers (default 0)
 *   opts.now      ISO timestamp the page clock is fixed to
 */
function boot(opts = {}) {
  const srcDir = opts.srcDir || ROOT;
  const route = opts.route || (() => []);
  const dom = new JSDOM('<!doctype html><html><head></head><body><div id="app"></div></body></html>', {
    runScripts: 'outside-only',
    url: 'https://dashboard.test/',
    pretendToBeVisual: true,
  });
  const window = dom.window;
  const context = dom.getInternalVMContext();
  const run = (code, filename) => new vm.Script(code, { filename: filename || 'inline.js' }).runInContext(context);

  // Fixed clock: new Date() and Date.now() return opts.now; explicit dates are untouched.
  run(`(function(){
    const RealDate = Date, NOW = RealDate.parse(${JSON.stringify(opts.now || NOW)});
    class FixedDate extends RealDate {
      constructor(...a){ if(a.length) super(...a); else super(NOW); }
      static now(){ return NOW; }
    }
    window.Date = FixedDate;
  })();`, 'clock.js');

  const queries = [];
  window.fetch = async (url, init) => {
    const body = JSON.parse((init && init.body) || '{}');
    queries.push(body.query);
    if (opts.onQuery) opts.onQuery(body.query, window);
    const rows = route(body.query || '');
    const ms = opts.delay ? opts.delay(body.query || '') : 0;
    if (ms) await new Promise((r) => setTimeout(r, ms));
    return { ok: true, status: 200, json: async () => toBQ(rows) };
  };

  FILES.forEach((f) => run(fs.readFileSync(path.join(srcDir, f), 'utf8'), f));

  const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
  const document = window.document;
  const click = (sel) => {
    const el = typeof sel === 'string' ? document.querySelector(sel) : sel;
    if (!el) throw new Error('click: no element for ' + sel);
    el.click();
  };
  const change = (sel, value) => {
    const el = document.querySelector(sel);
    if (!el) throw new Error('change: no element for ' + sel);
    el.value = value;
    el.dispatchEvent(new window.Event('change', { bubbles: true }));
  };
  return { window, document, run, queries, settle, click, change };
}

module.exports = { boot, toBQ, ROOT, NOW };
