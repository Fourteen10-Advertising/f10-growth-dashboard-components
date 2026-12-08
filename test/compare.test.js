/**
 * The compare calendar hook (controls.compare -> ctx.compare).
 *
 * e2e (prd US-041): given the compare calendar hook, when a test page registers a
 * compare calendar, then it renders without the page touching #f10-dr-pop.
 * The page is test/fixtures/compare-page.js, run as a dashboard's inline script.
 *
 * Run: node --test test/compare.test.js
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { boot } = require('./helpers/harness');

const PAGE_FILE = path.join(__dirname, 'fixtures', 'compare-page.js');
const PAGE = fs.readFileSync(PAGE_FILE, 'utf8');
const PICKER_INTERNAL = /f10-dr-|f10-cmp|f10-daterange|daterange/;

/* Boot the framework, then run the test page. Every DOM lookup the PAGE's own code
   makes (not the framework's) is recorded, so the test can prove the page never
   reaches into the picker. */
async function openPage() {
  const page = boot();
  const doc = page.document;
  const pageLookups = [];
  const fromPage = () => /compare-page\.js/.test((new Error().stack.split('\n')[3] || ''));
  for (const fn of ['getElementById', 'querySelector', 'querySelectorAll']) {
    const orig = doc[fn];
    doc[fn] = function (arg) { if (fromPage()) pageLookups.push(String(arg)); return orig.call(this, arg); };
  }
  page.run(PAGE, 'compare-page.js');
  await page.settle();
  return { page, doc, loads: page.window.COMPARE_LOADS, pageLookups };
}
const cmpBtn = (doc, mode) => doc.querySelector(`#f10-cmp-modes button[data-cmp="${mode}"]`);
const plain = (o) => JSON.parse(JSON.stringify(o));

test('e2e: a test page registers a compare calendar and it renders without touching #f10-dr-pop', async () => {
  assert.doesNotMatch(PAGE, PICKER_INTERNAL, 'the page source names no picker element');
  const { page, doc, loads, pageLookups } = await openPage();

  // Rendered by the framework, inside the date picker.
  const cmp = doc.getElementById('f10-cmp');
  assert.ok(cmp, 'compare control rendered');
  assert.strictEqual(cmp.closest('#f10-dr-pop'), doc.getElementById('f10-dr-pop'));
  assert.deepStrictEqual([...doc.querySelectorAll('#f10-cmp-modes button')].map((b) => b.textContent), ['Previous period', 'Previous year', 'Custom dates']);

  // A viewer picks custom comparison dates and applies.
  page.click('#f10-dr-trigger');
  assert.ok(cmpBtn(doc, 'prev').classList.contains('active'));
  assert.strictEqual(doc.getElementById('f10-cmp-cal').hidden, true);
  cmpBtn(doc, 'custom').click();
  assert.strictEqual(doc.getElementById('f10-cmp-cal').hidden, false);
  assert.strictEqual(doc.querySelector('#f10-cmp-month .dr-month-title').textContent, 'October 2026');
  page.click('#f10-cmp-month .dr-day[data-d="2026-10-12"]');
  page.click('#f10-cmp-month .dr-day[data-d="2026-10-06"]');
  assert.strictEqual(doc.getElementById('f10-cmp-sel').textContent, '6 Oct – 12 Oct');
  page.click('#f10-dr-apply');
  await page.settle();

  assert.deepStrictEqual(plain(loads.at(-1)), { mode: 'custom', s: '2026-10-06', e: '2026-10-12' });
  assert.strictEqual(doc.getElementById('growth-window').textContent, 'custom: 2026-10-06 to 2026-10-12');
  assert.strictEqual(doc.getElementById('f10-cmp-ind').hidden, false);
  assert.strictEqual(doc.getElementById('f10-cmp-ind').textContent, 'vs 6 Oct – 12 Oct');

  // The page's own code only looked up its own element.
  assert.ok(pageLookups.length > 0, 'lookups from the page are being recorded');
  assert.deepStrictEqual([...new Set(pageLookups)], ['growth-window']);
});

test('ctx.compare starts at the first option, resolved against the selected range', async () => {
  const { loads } = await openPage();
  assert.deepStrictEqual(plain(loads[0]), { mode: 'prev', s: '2026-10-22', e: '2026-11-04' });
});

test('Previous year resolves to the prior-year window and shows the indicator', async () => {
  const { page, doc, loads } = await openPage();
  assert.strictEqual(doc.getElementById('f10-cmp-ind').hidden, true, 'no indicator at the starting choice');
  page.click('#f10-dr-trigger');
  cmpBtn(doc, 'year').click();
  page.click('#f10-dr-apply');
  await page.settle();
  assert.deepStrictEqual(plain(loads.at(-1)), { mode: 'year', s: '2025-11-05', e: '2025-11-18' });
  assert.strictEqual(doc.getElementById('f10-cmp-ind').textContent, 'vs previous year');
});

test('changing the main range re-resolves prev/year and keeps a custom window', async () => {
  const { page, doc, loads } = await openPage();
  page.click('#f10-dr-trigger');
  page.click('#f10-dr-months .dr-day[data-d="2026-11-10"]');
  page.click('#f10-dr-months .dr-day[data-d="2026-11-16"]');
  page.click('#f10-dr-apply');
  await page.settle();
  assert.deepStrictEqual(plain(loads.at(-1)), { mode: 'prev', s: '2026-11-03', e: '2026-11-09' });
  page.click('#f10-dr-trigger');
  cmpBtn(doc, 'custom').click();
  page.click('#f10-cmp-month .dr-day[data-d="2026-10-01"]');
  page.click('#f10-cmp-month .dr-day[data-d="2026-10-07"]');
  page.click('#f10-dr-apply');
  await page.settle();
  page.click('#f10-dr-trigger');
  assert.ok(cmpBtn(doc, 'custom').classList.contains('active'), 'reopen shows the committed choice');
  assert.match(doc.querySelector('#f10-cmp-month .dr-day[data-d="2026-10-04"]').className, /in-range/);
  page.click('#f10-dr-months .dr-day[data-d="2026-11-01"]');
  page.click('#f10-dr-months .dr-day[data-d="2026-11-05"]');
  page.click('#f10-dr-apply');
  await page.settle();
  assert.deepStrictEqual(plain(loads.at(-1)), { mode: 'custom', s: '2026-10-01', e: '2026-10-07' });
});

test('Cancel discards a staged choice; Custom with no dates keeps the previous choice', async () => {
  const { page, doc, loads } = await openPage();
  page.click('#f10-dr-trigger');
  cmpBtn(doc, 'year').click();
  page.click('#f10-dr-cancel');
  page.click('#f10-dr-trigger');
  assert.ok(cmpBtn(doc, 'prev').classList.contains('active'));
  cmpBtn(doc, 'custom').click();
  assert.strictEqual(doc.getElementById('f10-cmp-sel').textContent, 'Pick a start and end date');
  page.click('#f10-dr-apply');
  await page.settle();
  assert.strictEqual(loads.at(-1).mode, 'prev');
  assert.strictEqual(doc.getElementById('f10-cmp-ind').hidden, true);
});

test('the compare calendar navigates on its own and clicks inside it keep the picker open', async () => {
  const { page, doc } = await openPage();
  page.click('#f10-dr-trigger');
  cmpBtn(doc, 'custom').click();
  const mainTitles = () => [...doc.querySelectorAll('#f10-dr-months .dr-month-title')].map((e) => e.textContent);
  const before = mainTitles();
  page.click('#f10-cmp-cal .f10-cmp-nav-btn[data-nav="-1"]');
  page.click('#f10-cmp-cal .f10-cmp-nav-btn[data-nav="-1"]');
  assert.strictEqual(doc.querySelector('#f10-cmp-month .dr-month-title').textContent, 'August 2026');
  assert.deepStrictEqual(mainTitles(), before);
  page.click('#f10-cmp-month .dr-day[data-d="2026-08-03"]');
  assert.strictEqual(doc.getElementById('f10-dr-pop').hidden, false);
  doc.querySelector('#f10-cmp-month .dr-day[data-d="2026-08-09"]').dispatchEvent(new page.window.MouseEvent('mouseover', { bubbles: true }));
  assert.match(doc.querySelector('#f10-cmp-month .dr-day[data-d="2026-08-05"]').className, /in-range/);
});

test('options choose and order the choices; auto leaves the window to each tab', async () => {
  const seen = [];
  const page = boot();
  page.window.__seen = seen;
  page.run(`renderGrowthDashboard({ clientName: 'Client B', controls: { compare: { options: ['auto', 'custom', 'bogus', 'auto'] } },
    tabs: [{ id: 't', body: '', load: async (ctx) => { window.__seen.push(ctx.compare); } }] });`);
  await page.settle();
  const doc = page.document;
  assert.deepStrictEqual([...doc.querySelectorAll('#f10-cmp-modes button')].map((b) => b.dataset.cmp), ['auto', 'custom']);
  assert.deepStrictEqual(plain(seen[0]), { mode: 'auto', s: null, e: null });
  page.click('#f10-dr-trigger');
  cmpBtn(doc, 'custom').click();
  page.click('#f10-cmp-month .dr-day[data-d="2026-10-20"]');
  page.click('#f10-dr-apply');
  await page.settle();
  assert.deepStrictEqual(plain(seen.at(-1)), { mode: 'custom', s: '2026-10-20', e: '2026-10-20' }, 'one click is a one-day range, like the main picker');
});

test('a custom window in another year than the main range shows its year', async () => {
  const { page, doc, loads } = await openPage();
  page.click('#f10-dr-trigger');
  cmpBtn(doc, 'custom').click();
  for (let i = 0; i < 10; i++) page.click('#f10-cmp-cal .f10-cmp-nav-btn[data-nav="-1"]');
  assert.strictEqual(doc.querySelector('#f10-cmp-month .dr-month-title').textContent, 'December 2025');
  page.click('#f10-cmp-month .dr-day[data-d="2025-12-01"]');
  assert.strictEqual(doc.getElementById('f10-cmp-sel').textContent, '1 Dec 2025 – pick end date');
  page.click('#f10-cmp-month .dr-day[data-d="2025-12-07"]');
  assert.strictEqual(doc.getElementById('f10-cmp-sel').textContent, '1 Dec 2025 – 7 Dec 2025');
  page.click('#f10-dr-apply');
  await page.settle();
  assert.strictEqual(doc.getElementById('f10-cmp-ind').textContent, 'vs 1 Dec 2025 – 7 Dec 2025');
  assert.deepStrictEqual(plain(loads.at(-1)), { mode: 'custom', s: '2025-12-01', e: '2025-12-07' });

  // A window crossing into the main range's year shows both years.
  page.click('#f10-dr-trigger');
  page.click('#f10-cmp-cal .f10-cmp-nav-btn[data-nav="1"]');
  page.click('#f10-cmp-month .dr-day[data-d="2026-01-04"]');
  page.click('#f10-cmp-cal .f10-cmp-nav-btn[data-nav="-1"]');
  page.click('#f10-cmp-month .dr-day[data-d="2025-12-29"]');
  assert.strictEqual(doc.getElementById('f10-cmp-sel').textContent, '29 Dec 2025 – 4 Jan 2026');
  page.click('#f10-dr-apply');
  await page.settle();
  assert.strictEqual(doc.getElementById('f10-cmp-ind').textContent, 'vs 29 Dec 2025 – 4 Jan 2026');
});

test('custom is never the starting choice: first non-custom option, else auto', async () => {
  const start = async (options) => {
    const page = boot();
    const seen = [];
    page.window.__seen = seen;
    page.window.__options = options;
    page.run(`renderGrowthDashboard({ clientName: 'C', controls: { compare: { options: window.__options } },
      tabs: [{ id: 't', body: '', load: async (ctx) => { window.__seen.push(ctx.compare); } }] });`);
    await page.settle();
    page.click('#f10-dr-trigger');
    const doc = page.document;
    return {
      first: plain(seen[0]),
      buttons: [...doc.querySelectorAll('#f10-cmp-modes button')].map((b) => b.dataset.cmp),
      active: [...doc.querySelectorAll('#f10-cmp-modes button.active')].map((b) => b.dataset.cmp),
      indicatorHidden: doc.getElementById('f10-cmp-ind').hidden,
    };
  };
  let r = await start(['custom', 'prev']);
  assert.deepStrictEqual(r.first, { mode: 'prev', s: '2026-10-22', e: '2026-11-04' });
  assert.deepStrictEqual(r.buttons, ['custom', 'prev'], 'button order still follows options');
  assert.deepStrictEqual(r.active, ['prev']);
  assert.strictEqual(r.indicatorHidden, true);
  r = await start(['custom', 'year', 'prev']);
  assert.strictEqual(r.first.mode, 'year');
  r = await start(['custom']);
  assert.deepStrictEqual(r.first, { mode: 'auto', s: null, e: null }, 'custom only: tabs keep their own window until dates are picked');
  assert.deepStrictEqual(r.active, []);
  assert.strictEqual(r.indicatorHidden, true);
});

test('every class the compare control adds is f10-cmp prefixed, so a page\'s own compare CSS cannot restyle it', async () => {
  const { page, doc } = await openPage();
  page.click('#f10-dr-trigger');
  cmpBtn(doc, 'custom').click();
  const nodes = [doc.getElementById('f10-cmp'), ...doc.querySelectorAll('#f10-cmp *'), doc.getElementById('f10-cmp-ind')];
  const classes = new Set(nodes.flatMap((el) => [...el.classList]));
  // Classes shared with the main picker existed before compare and are not new.
  const shared = new Set(['seg', 'active', 'dr-sel', 'dr-month', 'dr-month-title', 'dr-grid', 'dr-dow', 'dr-day', 'empty', 'is-start', 'is-end', 'in-range', 'is-today']);
  const added = [...classes].filter((c) => !shared.has(c));
  assert.ok(added.length >= 5);
  added.forEach((c) => assert.match(c, /^f10-cmp/, c));
  assert.strictEqual(doc.querySelectorAll('[class*="dr-compare"], [class*="cmpcal"], .cmp-indicator').length, 0);
});

test('options without custom render no calendar; no valid options or no date range means no compare', async () => {
  const run = async (controls) => {
    const page = boot();
    const seen = [];
    page.window.__seen = seen;
    page.window.__controls = controls;
    page.run(`renderGrowthDashboard({ clientName: 'C', controls: window.__controls, tabs: [{ id: 't', body: '', load: async (ctx) => { window.__seen.push(ctx); } }] });`);
    await page.settle();
    return { doc: page.document, ctx: seen[0] };
  };
  let r = await run({ compare: { options: ['prev', 'year'] } });
  assert.ok(r.doc.getElementById('f10-cmp'));
  assert.strictEqual(r.doc.getElementById('f10-cmp-cal'), null);
  r = await run({ compare: { options: ['nope'] } });
  assert.strictEqual(r.doc.getElementById('f10-cmp'), null);
  assert.strictEqual('compare' in r.ctx, false);
  r = await run({ dateRange: false, compare: true });
  assert.strictEqual(r.doc.getElementById('f10-cmp'), null);
  assert.strictEqual('compare' in r.ctx, false);
});
